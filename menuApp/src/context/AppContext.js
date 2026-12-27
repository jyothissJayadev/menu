// src/context/AppContext.js
import React, { createContext, useContext, useState, useMemo, useEffect, useCallback } from 'react';
import { Alert, Platform } from 'react-native';
import * as api from '../services/api';
import { isActiveOrder } from '../productionBoard';
import { ENV } from '../config/env';
import { useToast } from './ToastContext';

const AppContext = createContext();
const shopDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

function reportActionError(message) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert('Could not save change', message);
}

export const AppProvider = ({ children, signOut }) => {
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [{ orders, batches, boardRevision }, setBoard] = useState({
    orders: [],
    batches: [],
    boardRevision: -1,
  });
  const [lastSync, setLastSync] = useState(Date.now);
  const revision = React.useRef(-1);
  const refreshBoard = useCallback(async () => {
    try {
      const board = await api.getBoard(revision.current);
      setLastSync(Date.now());
      if (board.orders && board.revision > revision.current) {
        revision.current = board.revision;
        setBoard({
          orders: board.orders,
          batches: board.batches,
          boardRevision: board.revision,
        });
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  const [currentUser, setCurrentUser] = useState(() => api.getCurrentUser());
  const shop = currentUser?.activeShop || 'main';
  const [savingShop, setSavingShop] = useState(false);
  const [orderFilter, setOrderFilter] = useState(null);
  const orderShop = orderFilter ?? shop;
  const [previousShop, setPreviousShop] = useState(shop);
  if (shop !== previousShop) {
    setPreviousShop(shop);
    setOrderFilter(null);
  }

  async function changeShop(next) {
    if (savingShop || next === shop) return;
    setSavingShop(true);
    try {
      const profile = await api.selectActiveShop(next);
      setCurrentUser(profile);
      showToast('Active shop changed to ' + (profile.activeShop === 'new' ? 'New' : 'Main'));
    } catch (error) {
      showToast(error.message || 'Could not switch shops', 'error');
    } finally {
      setSavingShop(false);
    }
  }
  const stock = useMemo(() => {
    const counts = new Map();
    for (const b of batches) {
      for (const key of [b.itemId, JSON.stringify([b.itemId, b.variant])]) {
        const id = (b.location || 'main') + ':' + key;
        counts.set(id, (counts.get(id) || 0) + b.available);
      }
    }
    return (id, variant, location = shop) =>
      counts.get(location + ':' + (variant === undefined ? id : JSON.stringify([id, variant]))) || 0;
  }, [batches, shop]);
  const [loading, setLoading] = useState(true);
  const [activeStatusFilter, setActiveStatusFilter] = useState('all');
  const [isLiveConnected, setIsLiveConnected] = useState(false);

  // Server Connectivity & Error Tracking State
  const [isServerConnected, setIsServerConnected] = useState(null); // null = initial check, true = ok, false = disconnected
  const [isCheckingConnection, setIsCheckingConnection] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [internalError, setInternalError] = useState(null);

  // Dismiss an active internal server error banner
  const dismissInternalError = () => {
    setInternalError(null);
  };

  // Register API callbacks so any failed request immediately notifies the connection layer
  useEffect(() => {
    api.registerApiCallbacks({
      onConnectionChange: (connected, errorMsg) => {
        setIsServerConnected(connected);
        setIsLiveConnected(connected);
        if (!connected) {
          setServerError(errorMsg || 'Server is not connected.');
        } else {
          setServerError(null);
        }
      },
      onInternalError: (errorData) => {
        setInternalError({
          id: Date.now(),
          message: errorData.message || 'Internal Server Error',
          status: errorData.status || 500,
          timestamp: Date.now(),
        });
      },
    });

    return () => {
      api.registerApiCallbacks(null);
    };
  }, []);

  const refreshData = useCallback(async (isActive = () => true) => {
    if (!api.hasStaffSession()) return false;
    const latestUser = api.getCurrentUser();
    if (latestUser) setCurrentUser(latestUser);
    const [menuData, liveOrders] = await Promise.all([api.getMenu(), refreshBoard()]);
    if (!isActive()) return false;
    if (Array.isArray(menuData?.categories)) setCategories(menuData.categories);
    if (Array.isArray(menuData?.allItems)) setItems(menuData.allItems);
    return Boolean(menuData) && liveOrders;
  }, [refreshBoard]);

  useEffect(() => {
    let mounted = true;
    let ready = false;
    let polling = false;
    let orderPolls = 0;
    const poll = async () => {
      if (!mounted || polling || !api.hasStaffSession()) return;
      polling = true;
      try {
        if (!ready || orderPolls >= 4) {
          orderPolls = 0;
          ready = await refreshData(() => mounted);
        } else {
          ready = await refreshBoard();
          orderPolls += 1;
        }
      } finally {
        polling = false;
        if (mounted) setLoading(false);
      }
    };

    poll();
    const interval = setInterval(poll, ENV.POLL_INTERVAL_MS);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [refreshData, refreshBoard]);

  /**
   * Manually check server health and reconnect
   */
  const checkServerConnection = async () => {
    setIsCheckingConnection(true);
    try {
      const health = await api.checkHealth(ENV.HEALTH_TIMEOUT_MS);
      if (health.ok) {
        setIsServerConnected(true);
        setIsLiveConnected(true);
        setServerError(null);
        await refreshData();
        return true;
      } else {
        setIsServerConnected(false);
        setIsLiveConnected(false);
        setServerError(health.error || 'Server is not connected.');
        if (health.status && health.status >= 500) {
          setInternalError({
            id: Date.now(),
            message: health.error,
            status: health.status,
            timestamp: Date.now(),
          });
        }
        return false;
      }
    } catch (err) {
      setIsServerConnected(false);
      setIsLiveConnected(false);
      setServerError(err.message || 'Server is not connected.');
      return false;
    } finally {
      setIsCheckingConnection(false);
    }
  };

  const STATUS_TOASTS = {
    pending: 'Order is back on the To Make list',
    cooking: 'Order moved to Making',
    ready: 'Order marked as Ready',
    delivered: 'Order marked as Delivered',
    cancelled: 'Order cancelled',
  };

  const updateOrderStatus = async (orderId, status, reason, customToast) => {
    const saved = await api.updateOrderStatus(orderId, status, reason);
    if (saved) {
      await refreshBoard();
      showToast(
        customToast || STATUS_TOASTS[status] || 'Order updated',
        status === 'cancelled' ? 'info' : 'success'
      );
    } else if (api.hasStaffSession()) {
      reportActionError('The order status was not saved. Please try again.');
    }
    return saved;
  };

  const revertOrderStatus = async (orderId) => {
    const order = orders.find((entry) => entry._id === orderId);
    if (!order) return;
    const previous = { ready: 'cooking', delivered: 'ready' };
    const target = previous[order.status] || 'pending';
    const labels = {
      pending: 'To Make',
      cooking: 'Making',
      ready: 'Ready',
      delivered: 'Delivered',
    };
    return updateOrderStatus(
      orderId,
      target,
      undefined,
      `Order reverted to ${labels[target] || target}`
    );
  };

  const cancelOrder = (orderId, reason) => updateOrderStatus(orderId, 'cancelled', reason);

  const createNewOrder = async (orderData) => {
    const created = await api.createOrder(orderData);
    if (created) {
      await refreshBoard();
      showToast('Order created successfully');
    }
    return created;
  };

  const updateOrderDetails = async (orderId, orderData) => {
    const updated = await api.updateOrder(orderId, orderData);
    if (updated) {
      await refreshBoard();
      showToast('Order updated successfully');
    }
    return updated;
  };

  const refreshAfterSave = async (operation) => {
    const saved = await operation;
    if (saved) await refreshData();
    return saved;
  };

  const addItem = async (fields, categoryName) => {
    const saved = await refreshAfterSave(api.createMenuItem({ ...fields, categoryName }));
    if (saved) showToast('Menu item added');
    return saved;
  };

  const updateItem = async (itemId, fields, categoryName, silentToast = false) => {
    const saved = await refreshAfterSave(api.updateMenuItem(itemId, { ...fields, categoryName }));
    if (saved && !silentToast) showToast('Menu item updated');
    return saved;
  };

  const deleteItem = async (itemId) => {
    const saved = await refreshAfterSave(api.deleteMenuItem(itemId));
    if (saved) showToast('Menu item deleted');
    else if (api.hasStaffSession()) reportActionError('The item was not deleted. Please try again.');
  };

  const reorderCategories = async (ordered) => {
    const saved = await api.reorderCategories(ordered.map((category) => category._id));
    if (Array.isArray(saved?.categories)) {
      setCategories(saved.categories);
      showToast('Category order updated');
    } else if (api.hasStaffSession()) {
      reportActionError('Category order was not saved. Please try again.');
    }
  };

  const todayKey = shopDate.format(new Date());
  const todayOrders = useMemo(() => orders.filter((order) => {
    const placedAt = new Date(order.createdAt || order.startTime);
    return Number.isFinite(placedAt.getTime()) && shopDate.format(placedAt) === todayKey;
  }), [orders, todayKey]);

  const stats = useMemo(() => {
    const completedToday = todayOrders.filter((order) =>
      ['ready', 'completed', 'served', 'delivered'].includes(order.status)
    );
    const total = completedToday.reduce((sum, order) => sum + (order.total || 0), 0);
    const durations = completedToday.filter((order) => order.durationMinutes > 0).map((order) => order.durationMinutes);
    return {
      todayRevenue: total,
      totalOrdersToday: completedToday.length,
      pendingCount: orders.filter((order) => order.status === 'pending').length,
      activeOrderCount: orders.filter(isActiveOrder).length,
      cookingCount: orders.filter((order) => ['cooking', 'preparing'].includes(order.status)).length,
      completedCount: orders.filter((order) => ['ready', 'completed', 'served'].includes(order.status)).length,
      deliveredCount: orders.filter((order) => order.status === 'delivered').length,
      averageOrderValue: completedToday.length ? Math.round(total / completedToday.length) : 0,
      avgPrepTimeMinutes: durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : 0,
    };
  }, [orders, todayOrders]);

  // Derive customer database dynamically from live MongoDB database orders
  const derivedCustomers = useMemo(() => {
    if (!orders || orders.length === 0) return [];
    const map = {};
    orders.forEach((ord) => {
      const phone = ord.phone;
      if (!phone) return;
      const name = ord.name || ord.customerName || 'Valued Customer';
      if (!map[phone]) {
        map[phone] = {
          _id: `cust-${phone.replace(/\s+/g, '')}`,
          name,
          phone,
          ordersCount: 0,
          totalSpent: 0,
          lastOrderDate: ord.createdAt || ord.startTime,
        };
      }
      map[phone].ordersCount += 1;
      if (ord.status !== 'cancelled') map[phone].totalSpent += Number(ord.total || 0);
      if (
        ord.createdAt &&
        (!map[phone].lastOrderDate || new Date(ord.createdAt) > new Date(map[phone].lastOrderDate))
      ) {
        map[phone].lastOrderDate = ord.createdAt;
      }
    });
    return Object.values(map);
  }, [orders]);

  const value = {
    signOut,
    currentUser,
    setCurrentUser,
    isLiveConnected,
    isServerConnected,
    isCheckingConnection,
    serverError,
    internalError,
    checkServerConnection,
    dismissInternalError,
    loading,
    refreshData,
    categories,
    items,
    orders, batches, boardRevision, shop, changeShop, savingShop, orderShop, setOrderFilter, stock, refreshBoard, lastSync,
    customers: derivedCustomers,
    todayOrders,
    activeStatusFilter,
    setActiveStatusFilter,
    updateOrderStatus,
    revertOrderStatus,
    cancelOrder,
    createNewOrder,
    updateOrderDetails,
    addItem,
    updateItem,
    deleteItem,
    reorderCategories,
    stats,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
