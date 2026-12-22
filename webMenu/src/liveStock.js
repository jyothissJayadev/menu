export function liveCakes(items) {
  return items.flatMap(item => {
    if (!item.variants?.length) return item.stock > 0 ? [item] : [];
    const variants = [...item.variants, ...(item.customWeights || [])].filter(variant => variant.stock > 0);
    return variants.length ? [{ ...item, variants, customWeights: [] }] : [];
  });
}
