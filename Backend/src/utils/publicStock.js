/**
 * Stock tal como lo ve el público (catálogo y visitantes del socket).
 *
 *  - Nunca negativo: un faltante (ALLOW_NEGATIVE_STOCK) es un dato interno; el
 *    cliente solo ve 0. Se recorta por variante, así un faltante en "Rojo" no
 *    le resta unidades a "Azul".
 *  - lastUnits ("Últimas unidades"): queda algo, pero no más que el stock
 *    mínimo. Se envía ya calculado para no exponer stockMin (Arquitectura §5.6).
 */
function publicStock(stock) {
  return Math.max(0, stock || 0);
}

function publicTotal(variants = []) {
  return variants.reduce((sum, v) => sum + publicStock(v.stock), 0);
}

function isLastUnits(stock, stockMin) {
  return stock > 0 && stock <= (stockMin || 0);
}

module.exports = { publicStock, publicTotal, isLastUnits };
