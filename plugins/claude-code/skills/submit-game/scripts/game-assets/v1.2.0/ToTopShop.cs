using System;
using System.Threading.Tasks;
using UnityEngine;

namespace ToTop.SDK {
    public static class ToTopShop {
        [Serializable] private class Buy { public string productId; public string idempotencyKey; }
        [Serializable] private class Order { public string orderId; }
        [Serializable] private class Debit { public string itemId; public int quantity; public string idempotencyKey; }
        private static Task<string> Call(string method, string json = "{}") { return ToTopGame.Instance.Call(method, json); }
        public static Task<string> Catalog() { return Call("payments.catalog"); }
        public static Task<string> Purchase(string productId, string key) { return Call("payments.purchase", JsonUtility.ToJson(new Buy { productId = productId, idempotencyKey = key })); }
        public static Task<string> GetOrder(string orderId) { return Call("payments.getOrder", JsonUtility.ToJson(new Order { orderId = orderId })); }
        public static Task<string> Restore() { return Call("payments.restore"); }
        public static Task<string> Acknowledge(string orderId) { return Call("payments.consume", JsonUtility.ToJson(new Order { orderId = orderId })); }
        public static Task<string> Inventory() { return Call("inventory.get"); }
        public static Task<string> Spend(string itemId, int quantity, string key) { return Call("inventory.spend", JsonUtility.ToJson(new Debit { itemId = itemId, quantity = quantity, idempotencyKey = key })); }
    }
}
