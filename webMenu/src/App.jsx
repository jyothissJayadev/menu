import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { CartProvider } from "./context/CartContext";
import { useCart } from "./context/useCart";
import { ServerStatusProvider } from "./context/ServerStatusContext";
import { ServerStatusBanner } from "./components/ServerStatusBanner";
import { MenuPage } from "./pages/MenuPage";
import { CartPage } from "./pages/CartPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { OrderTrackingPage } from "./pages/OrderTrackingPage";

function OrderingContent() {
  const { refreshMenu } = useCart();
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <ServerStatusBanner onRetrySuccess={refreshMenu} />
      <Outlet />
    </>
  );
}

function OrderingLayout() {
  return (
    <ServerStatusProvider>
      <CartProvider>
        <OrderingContent />
      </CartProvider>
    </ServerStatusProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<OrderingLayout />}>
          <Route index element={<MenuPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/order/:orderId" element={<OrderTrackingPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
