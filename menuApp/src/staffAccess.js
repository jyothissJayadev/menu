// Keep the restricted view until a recognized role is loaded.
export function hasFullWorkspace(role) {
  return ['admin', 'manager', 'chef'].includes(role);
}

export function canViewOrderHistory(role) {
  return role === 'staff' || hasFullWorkspace(role);
}

export function deliveryControl(role, status) {
  if (status === 'ready') return 'enabled';
  if (role === 'staff' && ['pending', 'preparing', 'cooking'].includes(status)) return 'waiting';
  return null;
}
