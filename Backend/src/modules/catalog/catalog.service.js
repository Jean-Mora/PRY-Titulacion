/**
 * Catálogo público: solo lectura y solo productos activos.
 *
 * Regla (Arquitectura §5.6): el catálogo nunca expone costo, stockMin ni datos
 * internos. Por eso las respuestas se arman campo por campo (toItem, toDetail)
 * en vez de devolver el documento: un campo nuevo del modelo no se publica
 * mientras no se agregue aquí a propósito.
 */
const AppError = require('../../utils/AppError');
const { toSkip, buildPage } = require('../../utils/pagination');
const { publicStock, publicTotal, isLastUnits } = require('../../utils/publicStock');
const { searchWords } = require('../../utils/searchRegex');
const Category = require('../categories/categories.model');
const Product = require('../products/products.model');

const { variantLabel } = Product;

/** Orden alfabético en español: "Ábaco" va con la A, no al final. */
const COLLATION = { locale: 'es', strength: 1 };

/** _id al final: con precios o nombres iguales, las páginas no repiten ni saltan productos. */
const SORT = {
  relevancia: { nameMatch: -1, name: 1, _id: 1 },
  nombre: { name: 1, _id: 1 },
  'precio-asc': { price: 1, name: 1, _id: 1 },
  'precio-desc': { price: -1, name: 1, _id: 1 },
  recientes: { createdAt: -1, _id: -1 },
};

function toItem(p, category) {
  const stock = publicTotal(p.variants);
  return {
    _id: p._id,
    slug: p.slug,
    sku: p.sku,
    name: p.name,
    price: p.price,
    imageUrl: p.imageUrl,
    category: category ? { name: category.name, slug: category.slug } : null,
    tags: p.tags,
    stock,
    available: stock > 0,
    lastUnits: isLastUnits(stock, p.stockMin),
    variantsCount: p.variants.length,
  };
}

function toDetail(p, category) {
  return {
    ...toItem(p, category),
    description: p.description,
    variants: p.variants.map((v) => {
      const stock = publicStock(v.stock);
      return {
        _id: v._id,
        sku: v.sku,
        label: variantLabel(v),
        color: v.color,
        size: v.size,
        model: v.model,
        stock,
        available: stock > 0,
        lastUnits: isLastUnits(stock, p.stockMin),
      };
    }),
  };
}

/**
 * Cada palabra debe aparecer en el nombre, la descripción, una variante, el SKU
 * o el nombre de la categoría: "cuaderno azul" encuentra el cuaderno cuya
 * variante es azul.
 */
function searchConditions(words, categories) {
  return words.map((rx) => ({
    $or: [
      { name: rx },
      { description: rx },
      { sku: rx },
      { 'variants.sku': rx },
      { 'variants.color': rx },
      { 'variants.size': rx },
      { 'variants.model': rx },
      { categoryId: { $in: categories.filter((c) => rx.test(c.name)).map((c) => c._id) } },
    ],
  }));
}

async function list({ q, category: slug, minPrice, maxPrice, tag, available, sort, page, limit }) {
  // Las categorías son pocas (decenas): se leen una vez para filtrar, buscar y mostrar.
  const categories = await Category.find().select('name slug description').lean();
  const category = slug ? categories.find((c) => c.slug === slug) : null;
  if (slug && !category) throw AppError.notFound('Esa categoría no existe.', 'CATEGORY_NOT_FOUND');

  const words = searchWords(q);
  const match = { active: true };
  if (category) match.categoryId = category._id;
  if (minPrice !== undefined || maxPrice !== undefined) {
    match.price = {};
    if (minPrice !== undefined) match.price.$gte = minPrice;
    if (maxPrice !== undefined) match.price.$lte = maxPrice;
  }
  if (tag) match.tags = tag;
  // Con stock = al menos una variante con unidades.
  if (available === true) match['variants.stock'] = { $gt: 0 };
  if (available === false) match['variants.stock'] = { $not: { $gt: 0 } };
  if (words.length > 0) match.$and = searchConditions(words, categories);

  const pipeline = [{ $match: match }];
  if (sort === 'relevancia') {
    // true si todas las palabras están en el nombre: esos van primero.
    pipeline.push({ $addFields: { nameMatch: { $and: words.map((regex) => ({ $regexMatch: { input: '$name', regex } })) } } });
  }
  pipeline.push({ $sort: SORT[sort] }, { $skip: toSkip({ page, limit }) }, { $limit: limit });

  const [products, total] = await Promise.all([
    Product.aggregate(pipeline).collation(COLLATION),
    Product.countDocuments(match),
  ]);

  const byId = new Map(categories.map((c) => [String(c._id), c]));
  return {
    ...buildPage(products.map((p) => toItem(p, byId.get(String(p.categoryId)))), total, { page, limit }),
    category: category ? { name: category.name, slug: category.slug, description: category.description } : null,
  };
}

/** Un producto inactivo responde igual que uno que no existe. */
async function getBySlug(slug) {
  const product = await Product.findOne({ slug, active: true }).lean();
  if (!product) throw AppError.notFound('Este producto no existe o ya no está disponible.', 'PRODUCT_NOT_FOUND');
  const category = await Category.findById(product.categoryId).select('name slug').lean();
  return toDetail(product, category);
}

module.exports = { list, getBySlug };
