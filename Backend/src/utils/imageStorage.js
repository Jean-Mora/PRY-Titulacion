/**
 * Almacenamiento de imágenes de productos.
 *
 *  - Con S3_BUCKET_IMAGES: se suben a S3 con la clave products/<id>/<uuid>.<ext>.
 *    Las credenciales vienen del rol de IAM de EC2 (config/s3.js). La URL
 *    pública usa IMAGES_BASE_URL (CloudFront) o, si falta, la del bucket.
 *  - Sin bucket y fuera de producción: se guardan en UPLOADS_DIR y la API las
 *    sirve en /api/uploads/... Sirve para desarrollar y probar sin AWS.
 *  - En producción sin bucket: la subida responde 503 (no se escribe en el
 *    disco de EC2, que se pierde al reemplazar la instancia).
 *
 * El tipo real del archivo se comprueba por sus primeros bytes, no por la
 * extensión ni por el Content-Type que manda el navegador.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const { PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const env = require('../config/env');
const { getS3Client } = require('../config/s3');
const { uuid } = require('./uuid');
const AppError = require('./AppError');
const logger = require('./logger');

const LOCAL_PREFIX = '/api/uploads/';

/** Firma de los formatos admitidos → { ext, contentType } o null. */
function sniffImage(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: 'jpg', contentType: 'image/jpeg' };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', contentType: 'image/png' };
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', contentType: 'image/webp' };
  }
  return null;
}

function driver() {
  if (env.S3_BUCKET_IMAGES) return 's3';
  if (!env.isProduction) return 'local';
  return null;
}

function localDir() {
  return path.resolve(__dirname, '../..', env.UPLOADS_DIR);
}

function s3PublicUrl(key) {
  const base = env.IMAGES_BASE_URL?.replace(/\/$/, '') ?? `https://${env.S3_BUCKET_IMAGES}.s3.${env.AWS_REGION}.amazonaws.com`;
  return `${base}/${key}`;
}

/** Forma exacta de las claves que genera saveProductImage. */
const KEY_RE = /^products\/[a-f\d]{24}\/[\w-]+\.(?:jpg|png|webp)$/i;

/**
 * Clave dentro del almacenamiento a partir de la URL guardada en el producto
 * (o null si no es nuestra). Solo se aceptan claves con la forma exacta que
 * generamos: así un valor como "/api/uploads/../../.env" nunca llega a fs.rm.
 */
function keyFromUrl(url) {
  if (!url) return null;
  if (url.startsWith(LOCAL_PREFIX)) {
    const key = url.slice(LOCAL_PREFIX.length);
    return KEY_RE.test(key) ? key : null;
  }
  const match = url.match(/(products\/[a-f\d]{24}\/[\w-]+\.(?:jpg|png|webp))$/i);
  return match ? match[1] : null;
}

/**
 * Guarda la imagen y devuelve su URL pública.
 * @param {string} productId
 * @param {Buffer} buffer
 */
async function saveProductImage(productId, buffer) {
  const type = sniffImage(buffer);
  if (!type) throw AppError.badRequest('El archivo no es una imagen JPG, PNG o WebP válida.', undefined, 'INVALID_FILE_TYPE');

  const mode = driver();
  if (!mode) {
    throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'La subida de imágenes no está configurada en el servidor (falta S3_BUCKET_IMAGES).');
  }

  const key = `products/${productId}/${uuid()}.${type.ext}`;
  if (mode === 's3') {
    try {
      await getS3Client().send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET_IMAGES,
          Key: key,
          Body: buffer,
          ContentType: type.contentType,
          // El nombre cambia en cada subida, así que puede guardarse en caché un año.
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    } catch (err) {
      // Permisos del rol de IAM, bucket inexistente, red… El detalle va al log, no al cliente.
      logger.error(`No se pudo subir ${key} a S3:`, err);
      throw new AppError(502, 'STORAGE_ERROR', 'No se pudo guardar la imagen. Intenta de nuevo en unos minutos.');
    }
    return s3PublicUrl(key);
  }

  const file = path.join(localDir(), key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, buffer);
  return `${LOCAL_PREFIX}${key}`;
}

/** Borra una imagen anterior. Si falla solo se registra: no debe impedir la operación principal. */
async function deleteImageByUrl(url) {
  const key = keyFromUrl(url);
  const mode = driver();
  if (!key || !mode) return;
  try {
    if (mode === 's3') {
      await getS3Client().send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET_IMAGES, Key: key }));
    } else {
      await fs.rm(path.join(localDir(), key), { force: true });
    }
  } catch (err) {
    logger.warn(`No se pudo borrar la imagen ${key}: ${err.message}`);
  }
}

module.exports = { saveProductImage, deleteImageByUrl, sniffImage, keyFromUrl, localDir, driver, LOCAL_PREFIX };
