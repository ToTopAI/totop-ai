# Game payments · SDK 1.2.0

Use the pinned ToTop SDK on HTML5, Unity WebGL and Godot Web. The host must report `payments.state` as `available` or `mock`. Local and cloud previews use simulated orders. Keep the 1.1 Playgama adapter for Playgama distribution. Website and supported desktop hosts can open the platform checkout. Store-distributed mobile apps keep the capability disabled.

## Connect a game

For a new project call `create_game_project` with `sdkVersion: "1.2.0"`. For an existing project run `inspect_game_project`, then `plan_game_sdk_integration` with the payments capability and `install_game_sdk` with `sdkVersion: "1.2.0"` and a new SDK folder. Preserve existing save files. Point the game's actual entry/template at the new asset. An existing manifest is preserved by the installer. Set its sdkVersion to 1.2.0, bind the owned gameId and include payments in capabilities. Rebuild the export. Unity uses ToTopShop and its existing ToTop game bridge. Godot uses ToTopShop and the ToTop autoload. Forward orderChanged, inventoryChanged and playerChanged to the active shop screen.

In creator center open the game's payment panel or use the authenticated tools list_game_products and publish_game_product. For a new SKU use expectedVersion 0 and a UUID operation key. Pass gameId, idempotencyKey and product, for example:

```json
{"gameId":"<owned game UUID>","idempotencyKey":"<UUID for this change>","product":{"productId":"coins_100","expectedVersion":0,"title":"100 coins","description":"Spend coins on outfits in the game shop.","cents":99,"kind":"consumable","item":"coins","quantity":100,"active":true}}
```

A permanent product uses kind permanent and quantity 1. To change price or unlist, send the entire edited product with its current version and a new key. Inspect list_game_products on an ambiguous write. A platform block overrides developer publication.

The optional `product.description` accepts one line of up to 240 characters. Describe what the player receives. Omitting it on edit preserves the previous version’s text. Send an empty string to restore the automatic description based on the type and quantity. The platform uses the game’s approved, published cover when available. Games cannot supply a checkout image URL or change the platform’s color settings.

## Use the player's inventory

```js
await ToTopGame.init({gameId})
const state = ToTopGame.getCapabilities().payments.state
if (state === 'available' || state === 'mock') {
  showStore(await ToTopGame.payments.catalog(), {simulated: state === 'mock'})
}
async function restorePlayer() {
  const orders = await ToTopGame.payments.restore()
  showOrders(orders)
  renderInventory(await ToTopGame.inventory.get())
}
ToTopGame.on('playerChanged', async player => {
  clearPlayerView()
  if (player) await restorePlayer()
})
ToTopGame.on('orderChanged', showOrder)
ToTopGame.on('inventoryChanged', renderInventory)

async function buy(productId, operationId) {
  if (!ToTopGame.player.get() && state !== 'mock') await ToTopGame.player.login()
  const order = await ToTopGame.payments.purchase(productId, {idempotencyKey: operationId})
  showOrder(order)
  if (order.status === 'pending') showPending(order.id)
  await restorePlayer()
}
async function useCoins(operationId) {
  renderInventory(await ToTopGame.inventory.spend('coins', 10, {idempotencyKey: operationId}))
}
```

Connect the example functions to actual game buttons and renderers. Generate a UUID once per player action and retain it for retries scoped to that player and game. On load or focus refresh orders and inventory. On timeout call getOrder if an order ID is known, otherwise restore before retrying with the same key. A receipt acknowledgement via payments.consume never changes inventory. Store gameplay progress separately. Restricted inventory is unusable, including permanent unlocks with restricted=true. On INSUFFICIENT_BALANCE refresh stock. On AUTH_REQUIRED prompt login. PURCHASE_CANCELLED leaves the player in the game, ACCOUNT_CHANGED clears the old player's view. Show pending orders while Stripe confirms asynchronous payments.

## Acceptance and reporting

In each Agent test the installed game in a browser. Buy coins, repeat the identical spend key, reload, buy a permanent item twice and switch players. In a payment-enabled release verify the external test Checkout, close it before returning and restore through a new authenticated session. Preview results establish only simulated purchases.

Creators can query get_game_orders and get_game_finance with the gameId and a UTC date period (from inclusive, until exclusive). The finance stream records transaction and settlement currency independently. Null fees and net mean reconciliation is pending. Export CSV for manual settlement.

When refreshing after a checkout return, listen for the page becoming visible. Keep existing purchase controls interactive during a background refresh. Disabling a focused button between pointer-down and click can discard the player's first click.
