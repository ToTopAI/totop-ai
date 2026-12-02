extends RefCounted
class_name ToTopShop

static func catalog() -> Dictionary:
    return await ToTop.call_sdk("payments.catalog")

static func purchase(product_id: String, operation: String) -> Dictionary:
    return await ToTop.call_sdk("payments.purchase", {"productId":product_id,"idempotencyKey":operation})

static func get_order(order_id: String) -> Dictionary:
    return await ToTop.call_sdk("payments.getOrder", {"orderId":order_id})

static func restore() -> Dictionary:
    return await ToTop.call_sdk("payments.restore")

static func acknowledge(order_id: String) -> Dictionary:
    return await ToTop.call_sdk("payments.consume", {"orderId":order_id})

static func inventory() -> Dictionary:
    return await ToTop.call_sdk("inventory.get")

static func spend(item_id: String, quantity: int, operation: String) -> Dictionary:
    return await ToTop.call_sdk("inventory.spend", {"itemId":item_id,"quantity":quantity,"idempotencyKey":operation})
