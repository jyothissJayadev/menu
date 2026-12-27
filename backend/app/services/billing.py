from decimal import Decimal, InvalidOperation

from ..common import fail, now


def paise(value):
    if type(value) not in (int, float):
        fail(400, "Enter a numeric amount.")
    try:
        amount = Decimal(str(value)) * 100
        if amount.is_finite() and 0 <= amount <= 10**12 and amount == int(amount):
            return int(amount)
    except InvalidOperation:
        pass
    fail(400, "Enter a non-negative amount with up to two decimal places.")


def note(value):
    if not isinstance(value, str) or len(value) > 200:
        fail(400, "Use a note of up to 200 characters.")
    return value.strip()


def price(order, discount):
    subtotal = sum(paise(i["price"]) * i["qty"] for i in order["items"])
    amount = 0
    if discount is not None:
        if not isinstance(discount, dict) or discount.get("type") not in ("amount", "percentage"):
            fail(400, "Choose a discount type.")
        value = paise(discount.get("value"))
        percent = discount["type"] == "percentage"
        if not value or value > (10000 if percent else subtotal):
            fail(400, "Discount exceeds the order value or is zero.")
        amount = (subtotal * value + 5000) // 10000 if percent else value
        discount = dict(type=discount["type"], value=value / 100, amount=amount / 100,
                        reason=note(discount.get("reason", "")))
    order.update(subtotal=subtotal / 100, discount=discount, total=(subtotal - amount) / 100)
    balance(order)


def balance(order, target=None):
    if "payments" not in order:
        return
    paid = sum(paise(p["amount"]) * (-1 if p["type"] == "refund" else 1)
               for p in order["payments"])
    due = (0 if (target or order["status"]) == "cancelled" else paise(order["total"])) - paid
    status = "refund" if due < 0 else "paid" if not due else "partial" if paid else "unpaid"
    order.update(amountPaid=paid / 100, balanceDue=max(0, due) / 100,
                 refundDue=max(0, -due) / 100, paymentStatus=status)


def record(order, data, user, *, existing=False):
    if not isinstance(data, dict) or data.get("method") not in ("cash", "upi", "card"):
        fail(400, "Select a payment method.")
    token = data.get("id")
    if not isinstance(token, str) or not 1 <= len(token) <= 128:
        fail(400, "Invalid payment ID.")
    kind = data.get("type")
    if kind not in ("payment", "refund"):
        fail(400, "Invalid payment type.")
    amount = paise(data.get("amount"))
    entry = dict(id=token, type=kind, amount=amount / 100, method=data["method"],
                 note=note(data.get("note", "")))
    for previous in order.get("payments", []):
        if previous["id"] == token:
            if any(previous[k] != v for k, v in entry.items()):
                fail(409, "Payment ID already used.")
            return False
    # A retry can arrive after the original payment advanced the revision.
    if existing:
        if data.get("revision") != order.get("revision"):
            fail(409, "Order changed. Refresh and check the balance.")
        if data.get("deliver") and "discount" in data:
            if order["status"] != "ready" or data.get("type") != "payment":
                fail(409, "Finish preparation before collecting payment.")
            price(order, data.get("discount"))
            if order.get("refundDue"):
                fail(409, "Discount cannot reduce total below the paid amount.")
    if kind == "refund" and user.get("role") not in ("admin", "manager"):
        fail(403, "Ask a manager to record the refund.")
    if "payments" not in order:
        fail(409, "Reconcile this legacy order first.")
    limit = order["amountPaid"] if kind == "refund" else order["balanceDue"]
    if not amount or amount > paise(limit):
        fail(409, "Check the amount against the latest balance.")
    order["payments"].append(dict(entry, createdAt=now(), recordedBy=user["id"], by=user["name"]))
    balance(order)
    return True
