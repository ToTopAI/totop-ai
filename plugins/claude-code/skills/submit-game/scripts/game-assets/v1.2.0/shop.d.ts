import { ToTopError, type Method, type RuntimeContext } from './protocol.js';
export declare const SDK_VERSION = "1.2.0";
export { ToTopError };
export declare const SHOP_METHODS: readonly ["payments.catalog", "payments.purchase", "payments.getOrder", "payments.restore", "payments.consume", "inventory.get", "inventory.spend", "referral.bind", "referral.claimCode", "referral.me"];
export type ShopMethod = typeof SHOP_METHODS[number];
export type ReferralListStatus = 'unpaid' | 'paid' | 'expired';
export interface ReferralMe {
    owned: boolean;
    nickname: string;
    avatarUrl: string;
    code: string | null;
    boundCode: string | null;
    totals: {
        owedCents: number;
        settledCents: number;
    };
    referrals: {
        nickname: string;
        status: ReferralListStatus;
        settleStatus?: string;
        commissionCents?: number | null;
        boundAt: string;
    }[];
}
export interface ShopProduct {
    id: string;
    version: number;
    title: string;
    cents: number;
    currency: 'usd';
    kind: 'consumable' | 'permanent';
    item: string;
    quantity: number;
}
export interface ShopOrder {
    id: string;
    productId: string;
    status: 'pending' | 'fulfilled' | 'expired' | 'failed' | 'cancelled' | 'restricted';
    cents: number;
    currency: 'usd';
    mock: boolean;
}
export interface InventoryItem {
    item: string;
    kind: 'consumable' | 'permanent';
    balance: number;
    restricted: boolean;
}
export declare function createGameClient(): {
    version: string;
    init(options?: {
        gameId?: string;
        hostOrigins?: string[];
    }): Promise<RuntimeContext>;
    getContext: () => RuntimeContext;
    getCapabilities: () => import("./protocol.js").Capabilities;
    invoke<T>(method: Method | ShopMethod, args?: Record<string, unknown>): Promise<T>;
    on(name: string, listener: (value: unknown) => void): () => void;
    payments: {
        catalog: () => Promise<ShopProduct[]>;
        purchase: (productId: string, options?: {
            idempotencyKey?: string;
        }) => Promise<ShopOrder>;
        getOrder: (orderId: string) => Promise<ShopOrder>;
        restore: () => Promise<ShopOrder[]>;
        consume: (orderId: string) => Promise<ShopOrder>;
    };
    inventory: {
        get: () => Promise<InventoryItem[]>;
        spend: (itemId: string, quantity: number, options: {
            idempotencyKey: string;
        }) => Promise<InventoryItem[]>;
    };
    referral: {
        bind: (code: string) => Promise<{
            bound: boolean;
            commissionCredited: boolean;
            boundAt?: string;
        }>;
        claimCode: () => Promise<{
            id: string;
            code: string;
            created_at: string;
        }>;
        me: () => Promise<ReferralMe>;
    };
    dispose(): void;
    device: {
        getInfo: () => {
            viewport: {
                width: number;
                height: number;
                safeArea: {
                    top: number;
                    right: number;
                    bottom: number;
                    left: number;
                };
            };
            touch: boolean;
            primaryPointer: "fine" | "coarse" | "none";
            reducedMotion: boolean;
            orientation: "portrait" | "landscape";
        };
    };
    lifecycle: {
        loadingProgress: (percent: number) => Promise<void>;
        ready(): Promise<void>;
        gameplayStart(): Promise<void>;
        gameplayStop(): Promise<void>;
        level: (name: "started" | "completed" | "failed", levelId: string) => Promise<void>;
    };
    player: {
        get: () => import("./protocol.js").PlayerProfile;
        login: () => Promise<import("./protocol.js").PlayerProfile>;
    };
    storage: {
        load: (slot?: number) => Promise<import("./protocol.js").SaveRecord | null>;
        save: (slot: number, payload: Record<string, unknown>, options: {
            schemaVersion: number;
            baseRevision: number;
        }) => Promise<import("./protocol.js").SaveRecord>;
        list: () => Promise<import("./protocol.js").SaveRecord[]>;
        restore: (slot: number, choice: "cloud" | "guest", baseRevision: number) => Promise<import("./protocol.js").SaveRecord | null>;
        flush: () => Promise<{
            pending: number;
        }>;
    };
    config: {
        get: () => Promise<Record<string, unknown>>;
    };
    analytics: {
        track: (name: string, data?: Record<string, string | number | boolean | null>) => Promise<void>;
    };
    ads: {
        interstitial: (placement: string) => Promise<import("./protocol.js").AdOutcome>;
        rewarded: (placement: string) => Promise<import("./protocol.js").AdOutcome>;
        banner: (placement: string) => Promise<{
            shown: boolean;
            mock: boolean;
        }>;
        hideBanner: () => Promise<void>;
    };
    leaderboards: {
        submit: (id: string, score: number) => Promise<unknown>;
        entries: (id: string) => Promise<unknown>;
    };
    achievements: {
        list: () => Promise<unknown>;
        unlock: (id: string) => Promise<unknown>;
    };
    tasks: {
        list: () => Promise<unknown>;
        progress: (id: string, amount: number) => Promise<unknown>;
        claim: (id: string) => Promise<unknown>;
    };
    dailyRewards: {
        get: () => Promise<unknown>;
        claim: () => Promise<unknown>;
    };
    social: {
        share: () => Promise<unknown>;
        invite: (roomId: string) => Promise<unknown>;
        favorite: () => Promise<unknown>;
        rate: () => Promise<unknown>;
    };
    notifications: {
        schedule: (id: string) => Promise<unknown>;
        cancel: (id: string) => Promise<unknown>;
    };
    crossPromo: {
        list: () => Promise<unknown>;
        open: (gameId: string) => Promise<unknown>;
    };
    clipboard: {
        write: (text: string) => Promise<unknown>;
    };
};
export declare const ToTopGame: {
    version: string;
    init(options?: {
        gameId?: string;
        hostOrigins?: string[];
    }): Promise<RuntimeContext>;
    getContext: () => RuntimeContext;
    getCapabilities: () => import("./protocol.js").Capabilities;
    invoke<T>(method: Method | ShopMethod, args?: Record<string, unknown>): Promise<T>;
    on(name: string, listener: (value: unknown) => void): () => void;
    payments: {
        catalog: () => Promise<ShopProduct[]>;
        purchase: (productId: string, options?: {
            idempotencyKey?: string;
        }) => Promise<ShopOrder>;
        getOrder: (orderId: string) => Promise<ShopOrder>;
        restore: () => Promise<ShopOrder[]>;
        consume: (orderId: string) => Promise<ShopOrder>;
    };
    inventory: {
        get: () => Promise<InventoryItem[]>;
        spend: (itemId: string, quantity: number, options: {
            idempotencyKey: string;
        }) => Promise<InventoryItem[]>;
    };
    referral: {
        bind: (code: string) => Promise<{
            bound: boolean;
            commissionCredited: boolean;
            boundAt?: string;
        }>;
        claimCode: () => Promise<{
            id: string;
            code: string;
            created_at: string;
        }>;
        me: () => Promise<ReferralMe>;
    };
    dispose(): void;
    device: {
        getInfo: () => {
            viewport: {
                width: number;
                height: number;
                safeArea: {
                    top: number;
                    right: number;
                    bottom: number;
                    left: number;
                };
            };
            touch: boolean;
            primaryPointer: "fine" | "coarse" | "none";
            reducedMotion: boolean;
            orientation: "portrait" | "landscape";
        };
    };
    lifecycle: {
        loadingProgress: (percent: number) => Promise<void>;
        ready(): Promise<void>;
        gameplayStart(): Promise<void>;
        gameplayStop(): Promise<void>;
        level: (name: "started" | "completed" | "failed", levelId: string) => Promise<void>;
    };
    player: {
        get: () => import("./protocol.js").PlayerProfile;
        login: () => Promise<import("./protocol.js").PlayerProfile>;
    };
    storage: {
        load: (slot?: number) => Promise<import("./protocol.js").SaveRecord | null>;
        save: (slot: number, payload: Record<string, unknown>, options: {
            schemaVersion: number;
            baseRevision: number;
        }) => Promise<import("./protocol.js").SaveRecord>;
        list: () => Promise<import("./protocol.js").SaveRecord[]>;
        restore: (slot: number, choice: "cloud" | "guest", baseRevision: number) => Promise<import("./protocol.js").SaveRecord | null>;
        flush: () => Promise<{
            pending: number;
        }>;
    };
    config: {
        get: () => Promise<Record<string, unknown>>;
    };
    analytics: {
        track: (name: string, data?: Record<string, string | number | boolean | null>) => Promise<void>;
    };
    ads: {
        interstitial: (placement: string) => Promise<import("./protocol.js").AdOutcome>;
        rewarded: (placement: string) => Promise<import("./protocol.js").AdOutcome>;
        banner: (placement: string) => Promise<{
            shown: boolean;
            mock: boolean;
        }>;
        hideBanner: () => Promise<void>;
    };
    leaderboards: {
        submit: (id: string, score: number) => Promise<unknown>;
        entries: (id: string) => Promise<unknown>;
    };
    achievements: {
        list: () => Promise<unknown>;
        unlock: (id: string) => Promise<unknown>;
    };
    tasks: {
        list: () => Promise<unknown>;
        progress: (id: string, amount: number) => Promise<unknown>;
        claim: (id: string) => Promise<unknown>;
    };
    dailyRewards: {
        get: () => Promise<unknown>;
        claim: () => Promise<unknown>;
    };
    social: {
        share: () => Promise<unknown>;
        invite: (roomId: string) => Promise<unknown>;
        favorite: () => Promise<unknown>;
        rate: () => Promise<unknown>;
    };
    notifications: {
        schedule: (id: string) => Promise<unknown>;
        cancel: (id: string) => Promise<unknown>;
    };
    crossPromo: {
        list: () => Promise<unknown>;
        open: (gameId: string) => Promise<unknown>;
    };
    clipboard: {
        write: (text: string) => Promise<unknown>;
    };
};
