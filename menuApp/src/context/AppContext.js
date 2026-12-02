// src/context/AppContext.js
import React, { createContext, useContext, useState, useMemo, useEffect, useCallback } from 'react';
import { Alert, Platform } from 'react-native';
import * as api from '../services/api';
import { ENV } from '../config/env';

const AppContext = createContext();
const shopDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

function reportActionError(message) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert('Could not save change', message);
}

export const AppProvider = ({ children, signOut }) => {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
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
    const [menuData, liveOrders] = await Promise.all([api.getMenu(), api.getOrders()]);
    if (!isActive()) return false;
    if (Array.isArray(menuData?.categories)) setCategories(menuData.categories);
    if (Array.isArray(menuData?.allItems)) setItems(menuData.allItems);
    if (Array.isArray(liveOrders)) setOrders(liveOrders);
    return Boolean(menuData) && Array.isArray(liveOrders);
  }, []);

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
          const latest = await api.getOrders();
          orderPolls += 1;
          if (mounted && Array.isArray(latest)) setOrders(latest);
          ready = Array.isArray(latest);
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
  }, [refreshData]);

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

  const updateOrderStatus = async (orderId, status, reason) => {
    const saved = await api.updateOrderStatus(orderId, status, reason);
    if (saved) setOrders((prev) => prev.map((order) => order._id === orderId ? saved : order));
    else if (api.hasStaffSession()) reportActionError('The order status was not saved. Please try again.');
    return saved;
  };

  const revertOrderStatus = async (orderId) => {
    const order = orders.find((entry) => entry._id === orderId);
    if (!order) return;
    const previous = { completed: 'cooking', served: 'cooking', delivered: 'completed' };
    return updateOrderStatus(orderId, previous[order.status] || 'pending');
  };

  const cancelOrder = (orderId, reason) => updateOrderStatus(orderId, 'cancelled', reason);

  const createNewOrder = async (orderData) => {
    const created = await api.createOrder(orderData);
    if (created) setOrders((prev) => [created, ...prev.filter((order) => order._id !== created._id)]);
    return created;
  };

  const updateOrderDetails = async (orderId, orderData) => {
    const updated = await api.updateOrder(orderId, orderData);
    if (updated) setOrders((prev) => prev.map((order) => (order._id === orderId ? updated : order)));
    return updated;
  };

  const refreshAfterSave = async (operation) => {
    const saved = await operation;
    if (saved) await refreshData();
    return saved;
  };

  const addItem = (fields, categoryName) =>
    refreshAfterSave(api.createMenuItem({ ...fields, categoryName }));

  const updateItem = (itemId, fields, categoryName) =>
    refreshAfterSave(api.updateMenuItem(itemId, { ...fields, categoryName }));

  const deleteItem = async (itemId) => {
    const saved = await refreshAfterSave(api.deleteMenuItem(itemId));
    if (!saved && api.hasStaffSession()) reportActionError('The item was not deleted. Please try again.');
  };

  const toggleItemAvailability = async (itemId) => {
    const target = items.find((item) => item._id === itemId);
    if (!target) return;
    const saved = await updateItem(itemId, { available: target.available === false });
    if (!saved && api.hasStaffSession()) reportActionError('Availability was not saved. Please try again.');
  };

  const reorderCategories = async (ordered) => {
    const saved = await api.reorderCategories(ordered.map((category) => category._id));
    if (Array.isArray(saved?.categories)) setCategories(saved.categories);
    else if (api.hasStaffSession()) reportActionError('Category order was not saved. Please try again.');
  };

  const todayKey = shopDate.format(new Date());
  const todayOrders = useMemo(() => orders.filter((order) => {
    const placedAt = new Date(order.createdAt || order.startTime);
    return Number.isFinite(placedAt.getTime()) && shopDate.format(placedAt) === todayKey;
  }), [orders, todayKey]);

  const stats = useMemo(() => {
    const completedToday = todayOrders.filter((order) =>
      ['completed', 'served', 'delivered'].includes(order.status)
    );
    const total = completedToday.reduce((sum, order) => sum + (order.total || 0), 0);
    const durations = completedToday.filter((order) => order.durationMinutes > 0).map((order) => order.durationMinutes);
    return {
      todayRevenue: total,
      totalOrdersToday: completedToday.length,
      pendingCount: orders.filter((order) => order.status === 'pending').length,
      cookingCount: orders.filter((order) => ['cooking', 'preparing'].includes(order.status)).length,
      completedCount: orders.filter((order) => ['completed', 'served'].includes(order.status)).length,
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
    orders,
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
    toggleItemAvailability,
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
