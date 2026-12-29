const ORDER_SECTIONS = new Set(['history']);
const KITCHEN_STAGES = new Set(['baking', 'history']);
const CATALOG_SECTIONS = new Set(['menu', 'stock', 'finance', 'customers']);

const ROUTE_TITLES = {
  Orders: 'Orders',
  Kitchen: 'Kitchen',
  Edit: 'Catalog',
  Account: 'Account',
};

export function createLinkingConfig(fullWorkspace) {
  return {
    screens: {
      Orders: {
        path: 'orders/:section?',
        parse: { section: (value) => (ORDER_SECTIONS.has(value) ? value : undefined) },
        stringify: { section: (value) => (ORDER_SECTIONS.has(value) ? value : '') },
      },
      Kitchen: {
        path: 'kitchen/:stage?',
        parse: { stage: (value) => (KITCHEN_STAGES.has(value) ? value : undefined) },
        stringify: { stage: (value) => (KITCHEN_STAGES.has(value) ? value : '') },
      },
      ...(fullWorkspace
        ? {
            Edit: {
              path: 'catalog/:section?',
              parse: { section: (value) => (CATALOG_SECTIONS.has(value) ? value : undefined) },
              stringify: { section: (value) => (CATALOG_SECTIONS.has(value) ? value : '') },
            },
          }
        : {}),
      Account: 'account',
    },
  };
}

export function createLinking(fullWorkspace) {
  const origin = globalThis.location?.origin;
  return {
    prefixes: origin ? [origin] : [],
    config: createLinkingConfig(fullWorkspace),
  };
}

export function formatDocumentTitle(options, route, fullWorkspace) {
  const routeName = route?.name;
  const label = routeName === 'Kitchen' && !fullWorkspace
    ? 'Chiller'
    : options?.title || ROUTE_TITLES[routeName];
  return label ? `${label} · Lavino` : 'Lavino';
}
