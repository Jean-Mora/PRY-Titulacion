// Se ejecuta antes de cada archivo de pruebas (jest.setupFiles).
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
// Las imágenes de prueba se guardan en una carpeta temporal (sin S3), nunca en el proyecto.
process.env.UPLOADS_DIR = path.join(os.tmpdir(), `jean-fabri-uploads-test-${process.pid}`);
delete process.env.S3_BUCKET_IMAGES;
// Cada archivo decide el modo de inventario; no se hereda nada de la terminal.
delete process.env.ALLOW_NEGATIVE_STOCK;
