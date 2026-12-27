export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "member" | "staff" | "admin";

export const STAFF_PERMISSION_KEYS = [
  "manage_products",
  "manage_keys",
  "manage_orders",
  "manage_users",
  "manage_deposits",
  "manage_reviews",
  "manage_theme",
  "manage_music",
  "manage_settings",
] as const;

export type StaffPermissionKey = (typeof STAFF_PERMISSION_KEYS)[number];

export type StaffPermissions = Partial<Record<StaffPermissionKey, boolean>>;

export type ProductMode =
  | "paid_manual"
  | "paid_auto"
  | "service"
  | "free_link"
  | "free_direct";
export type OperationalStatus = "working" | "updating" | "maintenance";
export type DownloadVisibility = "public" | "buyers_only";
export type CouponDiscountType = "percent" | "fixed";
export type TicketStatus =
  | "open"
  | "staff_replied"
  | "member_replied"
  | "resolved"
  | "closed";
export type TicketCategory =
  | "warranty"
  | "key_issue"
  | "deposit"
  | "order_support"
  | "other";
export type TicketPriority = "normal" | "high";
export type TicketSenderRole = "member" | "staff" | "admin";
export type OrderFulfillmentMode = "manual" | "auto";
export type ProductKeyStatus = "available" | "sold" | "revoked";
export type OrderStatus =
  | "pending_approval"
  | "in_progress"
  | "completed"
  | "refunded";
export type DepositStatus =
  | "pending"
  | "paid"
  | "expired"
  | "failed"
  | "cancelled";
export type WithdrawalStatus =
  | "pending"
  | "completed"
  | "rejected"
  | "cancelled";
export type NotificationKind =
  | "order"
  | "service"
  | "deposit"
  | "withdrawal"
  | "ticket"
  | "system";
export type WalletTransactionType =
  | "deposit"
  | "purchase"
  | "refund"
  | "admin_credit"
  | "admin_debit"
  | "withdrawal"
  | "withdrawal_refund";

export interface ServiceFieldConfig {
  id: string;
  label: string;
  placeholder?: string;
  required?: boolean;
}

export interface VolumeTierConfig {
  min_qty: number;
  unit_price: number;
}

export interface ProductCustomSpecItem {
  label: string;
  value: string;
}

export type GameServiceType =
  | "account"
  | "account_random"
  | "item"
  | "boosting"
  | "other";

export interface ProductSpecsConfig {
  auto_delivery_kind?: "key_pool" | "fixed";
  stock_limit?: number | null;
  preview_video_url?: string | null;
  hwid_lock?: boolean;
  require_hwid?: boolean;
  game_service_type?: GameServiceType | null;
  account_code?: string | null;
  service_prerequisite?: string | null;
  group_title?: string | null;
  group_min_price?: number | null;
  group_package_count?: number | null;
  custom_specs?: ProductCustomSpecItem[];
  admin_hidden?: boolean;
  key_type?: string;
  duration_label?: string;
  device_limit?: string;
  compatibility?: string;
  activation_method?: string;
  delivery_time?: string;
  warranty_terms?: string;
}

export interface PrivateAlertSettings {
  telegram_enabled: boolean;
  telegram_bot_token: string;
  has_telegram_bot_token?: boolean;
  masked_telegram_bot_token?: string;
  telegram_chat_id: string;
  discord_enabled: boolean;
  discord_webhook_url: string;
  has_discord_webhook_url?: boolean;
  masked_discord_webhook_url?: string;
  notify_on_order: boolean;
  notify_on_deposit: boolean;
  notify_on_withdrawal: boolean;
  notify_on_ticket: boolean;
  notify_on_low_stock: boolean;
}

export interface RecentAnonymizedSale {
  order_id: string;
  masked_buyer: string;
  product_name: string;
  product_slug: string;
  quantity: number;
  created_at: string;
}

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string;
          email: string;
          full_name: string;
          avatar_url: string | null;
          role: UserRole;
          staff_permissions: Json;
          balance: number;
          bonus_balance?: number;
          is_banned: boolean;
          banned_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username?: string;
          email: string;
          full_name?: string;
          avatar_url?: string | null;
          role?: UserRole;
          staff_permissions?: Json;
          balance?: number;
          bonus_balance?: number;
          is_banned?: boolean;
          banned_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          username?: string;
          email?: string;
          full_name?: string;
          avatar_url?: string | null;
          role?: UserRole;
          staff_permissions?: Json;
          balance?: number;
          bonus_balance?: number;
          is_banned?: boolean;
          banned_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          sort_order: number;
          is_visible: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          sort_order?: number;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          sort_order?: number;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          category_id: string | null;
          name: string;
          slug: string;
          short_description: string;
          description: string;
          price: number;
          original_price: number | null;
          thumbnail_url: string | null;
          gallery_urls: Json;
          badge_text: string | null;
          is_featured: boolean;
          is_visible: boolean;
          is_on_sale: boolean;
          is_demo: boolean;
          sort_order: number;
          sold_count: number;
          product_mode: ProductMode;
          bypass_url: string | null;
          free_instruction: string;
          free_public_code: string | null;
          operational_status: OperationalStatus;
          version_label: string;
          download_url: string | null;
          download_visibility: DownloadVisibility;
          warranty_label: string;
          pre_purchase_note: string;
          variant_group: string | null;
          variant_label: string;
          variant_sort_order: number;
          hide_from_store_grid: boolean;
          service_fields: Json;
          sla_hours: number | null;
          sla_label: string;
          volume_tiers: Json;
          allow_preorder: boolean;
          flash_sale_price: number | null;
          flash_sale_ends_at: string | null;
          low_stock_threshold: number;
          cost_price: number;
          stock_limit?: number | null;
          key_pool_id?: string | null;
          product_specs?: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          category_id?: string | null;
          name: string;
          slug: string;
          short_description?: string;
          description?: string;
          price: number;
          original_price?: number | null;
          thumbnail_url?: string | null;
          gallery_urls?: Json;
          badge_text?: string | null;
          is_featured?: boolean;
          is_visible?: boolean;
          is_on_sale?: boolean;
          is_demo?: boolean;
          sort_order?: number;
          sold_count?: number;
          product_mode?: ProductMode;
          bypass_url?: string | null;
          free_instruction?: string;
          free_public_code?: string | null;
          operational_status?: OperationalStatus;
          version_label?: string;
          download_url?: string | null;
          download_visibility?: DownloadVisibility;
          warranty_label?: string;
          pre_purchase_note?: string;
          variant_group?: string | null;
          variant_label?: string;
          variant_sort_order?: number;
          hide_from_store_grid?: boolean;
          service_fields?: Json;
          sla_hours?: number | null;
          sla_label?: string;
          volume_tiers?: Json;
          allow_preorder?: boolean;
          flash_sale_price?: number | null;
          flash_sale_ends_at?: string | null;
          low_stock_threshold?: number;
          cost_price?: number;
          stock_limit?: number | null;
          key_pool_id?: string | null;
          product_specs?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          category_id?: string | null;
          name?: string;
          slug?: string;
          short_description?: string;
          description?: string;
          price?: number;
          original_price?: number | null;
          thumbnail_url?: string | null;
          gallery_urls?: Json;
          badge_text?: string | null;
          is_featured?: boolean;
          is_visible?: boolean;
          is_on_sale?: boolean;
          is_demo?: boolean;
          sort_order?: number;
          sold_count?: number;
          product_mode?: ProductMode;
          bypass_url?: string | null;
          free_instruction?: string;
          free_public_code?: string | null;
          operational_status?: OperationalStatus;
          version_label?: string;
          download_url?: string | null;
          download_visibility?: DownloadVisibility;
          warranty_label?: string;
          pre_purchase_note?: string;
          variant_group?: string | null;
          variant_label?: string;
          variant_sort_order?: number;
          hide_from_store_grid?: boolean;
          service_fields?: Json;
          sla_hours?: number | null;
          sla_label?: string;
          volume_tiers?: Json;
          allow_preorder?: boolean;
          flash_sale_price?: number | null;
          flash_sale_ends_at?: string | null;
          low_stock_threshold?: number;
          cost_price?: number;
          stock_limit?: number | null;
          key_pool_id?: string | null;
          product_specs?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_key_pool_id_fkey";
            columns: ["key_pool_id"];
            isOneToOne: false;
            referencedRelation: "key_pools";
            referencedColumns: ["id"];
          },
        ];
      };
      key_pools: {
        Row: {
          id: string;
          name: string;
          description: string;
          owner_id: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string;
          owner_id?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string;
          owner_id?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "key_pools_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "key_pools_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      product_keys: {
        Row: {
          id: string;
          seq?: number;
          product_id: string | null;
          pool_id?: string | null;
          key_value: string;
          status: ProductKeyStatus;
          order_id: string | null;
          sold_to: string | null;
          sold_at: string | null;
          revoked_at: string | null;
          hwid_hash?: string | null;
          hwid_bound_at?: string | null;
          hwid_reset_count?: number;
          hwid_last_reset_at?: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          product_id?: string | null;
          pool_id?: string | null;
          key_value: string;
          status?: ProductKeyStatus;
          order_id?: string | null;
          sold_to?: string | null;
          sold_at?: string | null;
          revoked_at?: string | null;
          hwid_hash?: string | null;
          hwid_bound_at?: string | null;
          hwid_reset_count?: number;
          hwid_last_reset_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string | null;
          pool_id?: string | null;
          key_value?: string;
          status?: ProductKeyStatus;
          order_id?: string | null;
          sold_to?: string | null;
          sold_at?: string | null;
          revoked_at?: string | null;
          hwid_hash?: string | null;
          hwid_bound_at?: string | null;
          hwid_reset_count?: number;
          hwid_last_reset_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_keys_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_keys_pool_id_fkey";
            columns: ["pool_id"];
            isOneToOne: false;
            referencedRelation: "key_pools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_product_keys_order_id";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_keys_sold_to_fkey";
            columns: ["sold_to"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_keys_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          id: string;
          order_code: string;
          user_id: string;
          product_id: string;
          quantity: number;
          unit_price: number;
          subtotal_amount: number;
          discount_amount: number;
          coupon_id: string | null;
          coupon_code: string | null;
          total_amount: number;
          cash_paid?: number;
          bonus_paid?: number;
          status: OrderStatus;
          fulfillment_mode: OrderFulfillmentMode;
          customer_note: string;
          admin_delivery_note: string | null;
          approved_at: string | null;
          approved_by: string | null;
          batch_code: string | null;
          service_inputs: Json;
          sla_deadline_at: string | null;
          started_at: string | null;
          started_by: string | null;
          is_preorder: boolean;
          idempotency_key: string;
          product_snapshot: Json;
          refund_reason: string | null;
          refunded_at: string | null;
          refunded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_code: string;
          user_id: string;
          product_id: string;
          quantity: number;
          unit_price: number;
          subtotal_amount?: number;
          discount_amount?: number;
          coupon_id?: string | null;
          coupon_code?: string | null;
          total_amount: number;
          cash_paid?: number;
          bonus_paid?: number;
          status?: OrderStatus;
          fulfillment_mode?: OrderFulfillmentMode;
          customer_note?: string;
          admin_delivery_note?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          batch_code?: string | null;
          service_inputs?: Json;
          sla_deadline_at?: string | null;
          started_at?: string | null;
          started_by?: string | null;
          is_preorder?: boolean;
          idempotency_key: string;
          product_snapshot?: Json;
          refund_reason?: string | null;
          refunded_at?: string | null;
          refunded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          order_code?: string;
          user_id?: string;
          product_id?: string;
          quantity?: number;
          unit_price?: number;
          subtotal_amount?: number;
          discount_amount?: number;
          coupon_id?: string | null;
          coupon_code?: string | null;
          total_amount?: number;
          cash_paid?: number;
          bonus_paid?: number;
          status?: OrderStatus;
          fulfillment_mode?: OrderFulfillmentMode;
          customer_note?: string;
          admin_delivery_note?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          batch_code?: string | null;
          service_inputs?: Json;
          sla_deadline_at?: string | null;
          started_at?: string | null;
          started_by?: string | null;
          is_preorder?: boolean;
          idempotency_key?: string;
          product_snapshot?: Json;
          refund_reason?: string | null;
          refunded_at?: string | null;
          refunded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_refunded_by_fkey";
            columns: ["refunded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      deposits: {
        Row: {
          id: string;
          user_id: string;
          provider: string;
          amount: number;
          requested_amount: number | null;
          status: DepositStatus;
          app_trans_id: string;
          zp_trans_id: string | null;
          order_url: string | null;
          qr_code: string | null;
          raw_callback: Json | null;
          error_note: string | null;
          transfer_note: string | null;
          user_note: string | null;
          checkout_intent?: Json | null;
          fulfilled_order_id?: string | null;
          fulfilled_batch_code?: string | null;
          user_confirmed_at?: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          expires_at: string;
          paid_at: string | null;
          last_queried_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          provider?: string;
          amount: number;
          requested_amount?: number | null;
          status?: DepositStatus;
          app_trans_id: string;
          zp_trans_id?: string | null;
          order_url?: string | null;
          qr_code?: string | null;
          raw_callback?: Json | null;
          error_note?: string | null;
          transfer_note?: string | null;
          user_note?: string | null;
          checkout_intent?: Json | null;
          fulfilled_order_id?: string | null;
          fulfilled_batch_code?: string | null;
          user_confirmed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          expires_at: string;
          paid_at?: string | null;
          last_queried_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          provider?: string;
          amount?: number;
          requested_amount?: number | null;
          status?: DepositStatus;
          app_trans_id?: string;
          zp_trans_id?: string | null;
          order_url?: string | null;
          qr_code?: string | null;
          raw_callback?: Json | null;
          error_note?: string | null;
          transfer_note?: string | null;
          user_note?: string | null;
          checkout_intent?: Json | null;
          fulfilled_order_id?: string | null;
          fulfilled_batch_code?: string | null;
          user_confirmed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          expires_at?: string;
          paid_at?: string | null;
          last_queried_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deposits_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposits_fulfilled_order_id_fkey";
            columns: ["fulfilled_order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposits_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      wallet_transactions: {
        Row: {
          id: string;
          seq: number;
          user_id: string;
          type: WalletTransactionType;
          amount: number;
          balance_before: number;
          balance_after: number;
          reference_id: string | null;
          note: string;
          actor_id: string | null;
          is_bonus?: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: WalletTransactionType;
          amount: number;
          balance_before: number;
          balance_after: number;
          reference_id?: string | null;
          note?: string;
          actor_id?: string | null;
          is_bonus?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          type?: WalletTransactionType;
          amount?: number;
          balance_before?: number;
          balance_after?: number;
          reference_id?: string | null;
          note?: string;
          actor_id?: string | null;
          is_bonus?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      reviews: {
        Row: {
          id: string;
          product_id: string;
          user_id: string | null;
          order_id: string | null;
          reviewer_name: string | null;
          rating: number;
          comment: string;
          is_visible: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          user_id?: string | null;
          order_id?: string | null;
          reviewer_name?: string | null;
          rating: number;
          comment?: string;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          user_id?: string | null;
          order_id?: string | null;
          reviewer_name?: string | null;
          rating?: number;
          comment?: string;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      site_settings: {
        Row: {
          id: number;
          data: Json;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          data?: Json;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          data?: Json;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "site_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      music_tracks: {
        Row: {
          id: string;
          title: string;
          artist: string;
          audio_url: string;
          cover_url: string | null;
          sort_order: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          artist?: string;
          audio_url: string;
          cover_url?: string | null;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          artist?: string;
          audio_url?: string;
          cover_url?: string | null;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      admin_audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          action: string;
          target_type: string;
          target_id: string | null;
          old_data: Json | null;
          new_data: Json | null;
          reason: string | null;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          action: string;
          target_type: string;
          target_id?: string | null;
          old_data?: Json | null;
          new_data?: Json | null;
          reason?: string | null;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_id?: string | null;
          action?: string;
          target_type?: string;
          target_id?: string | null;
          old_data?: Json | null;
          new_data?: Json | null;
          reason?: string | null;
          ip_address?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_audit_logs_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limits: {
        Row: {
          key: string;
          window_start: string;
          count: number;
        };
        Insert: {
          key: string;
          window_start?: string;
          count?: number;
        };
        Update: {
          key?: string;
          window_start?: string;
          count?: number;
        };
        Relationships: [];
      };
      coupons: {
        Row: {
          id: string;
          code: string;
          title: string;
          discount_type: CouponDiscountType;
          discount_value: number;
          max_discount_amount: number | null;
          min_order_amount: number;
          product_id: string | null;
          max_uses: number | null;
          max_uses_per_user: number;
          used_count: number;
          is_active: boolean;
          is_public_hint: boolean;
          starts_at: string | null;
          expires_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          title?: string;
          discount_type: CouponDiscountType;
          discount_value: number;
          max_discount_amount?: number | null;
          min_order_amount?: number;
          product_id?: string | null;
          max_uses?: number | null;
          max_uses_per_user?: number;
          used_count?: number;
          is_active?: boolean;
          is_public_hint?: boolean;
          starts_at?: string | null;
          expires_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          code?: string;
          title?: string;
          discount_type?: CouponDiscountType;
          discount_value?: number;
          max_discount_amount?: number | null;
          min_order_amount?: number;
          product_id?: string | null;
          max_uses?: number | null;
          max_uses_per_user?: number;
          used_count?: number;
          is_active?: boolean;
          is_public_hint?: boolean;
          starts_at?: string | null;
          expires_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupons_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupons_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          id: string;
          ticket_code: string;
          user_id: string;
          order_id: string | null;
          category: TicketCategory;
          subject: string;
          status: TicketStatus;
          priority: TicketPriority;
          last_message_at: string;
          resolved_at: string | null;
          resolved_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          ticket_code: string;
          user_id: string;
          order_id?: string | null;
          category: TicketCategory;
          subject: string;
          status?: TicketStatus;
          priority?: TicketPriority;
          last_message_at?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          ticket_code?: string;
          user_id?: string;
          order_id?: string | null;
          category?: TicketCategory;
          subject?: string;
          status?: TicketStatus;
          priority?: TicketPriority;
          last_message_at?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_tickets_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_messages: {
        Row: {
          id: string;
          ticket_id: string;
          sender_id: string | null;
          sender_role: TicketSenderRole;
          body: string;
          attachment_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          ticket_id: string;
          sender_id?: string | null;
          sender_role: TicketSenderRole;
          body: string;
          attachment_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          ticket_id?: string;
          sender_id?: string | null;
          sender_role?: TicketSenderRole;
          body?: string;
          attachment_url?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_ticket_messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      order_costs: {
        Row: {
          order_id: string;
          unit_cost: number;
          total_cost: number;
          created_at: string;
        };
        Insert: {
          order_id: string;
          unit_cost?: number;
          total_cost?: number;
          created_at?: string;
        };
        Update: {
          order_id?: string;
          unit_cost?: number;
          total_cost?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      user_notifications: {
        Row: {
          id: string;
          user_id: string;
          kind: NotificationKind;
          title: string;
          body: string;
          href: string;
          is_read: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: NotificationKind;
          title: string;
          body?: string;
          href?: string;
          is_read?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: NotificationKind;
          title?: string;
          body?: string;
          href?: string;
          is_read?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      withdrawal_requests: {
        Row: {
          id: string;
          request_code: string;
          user_id: string;
          amount: number;
          bank_name: string;
          account_number: string;
          account_holder: string;
          user_note: string;
          status: WithdrawalStatus;
          admin_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          request_code: string;
          user_id: string;
          amount: number;
          bank_name: string;
          account_number: string;
          account_holder: string;
          user_note?: string;
          status?: WithdrawalStatus;
          admin_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          request_code?: string;
          user_id?: string;
          amount?: number;
          bank_name?: string;
          account_number?: string;
          account_holder?: string;
          user_note?: string;
          status?: WithdrawalStatus;
          admin_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "withdrawal_requests_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_private_settings: {
        Row: {
          id: number;
          telegram_enabled: boolean;
          telegram_bot_token: string;
          telegram_chat_id: string;
          discord_enabled: boolean;
          discord_webhook_url: string;
          notify_on_order: boolean;
          notify_on_deposit: boolean;
          notify_on_withdrawal: boolean;
          notify_on_ticket: boolean;
          notify_on_low_stock: boolean;
          card_gateway_enabled: boolean;
          card_gateway_url: string;
          card_gateway_partner_id: string;
          card_gateway_partner_key: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          telegram_enabled?: boolean;
          telegram_bot_token?: string;
          telegram_chat_id?: string;
          discord_enabled?: boolean;
          discord_webhook_url?: string;
          notify_on_order?: boolean;
          notify_on_deposit?: boolean;
          notify_on_withdrawal?: boolean;
          notify_on_ticket?: boolean;
          notify_on_low_stock?: boolean;
          card_gateway_enabled?: boolean;
          card_gateway_url?: string;
          card_gateway_partner_id?: string;
          card_gateway_partner_key?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          telegram_enabled?: boolean;
          telegram_bot_token?: string;
          telegram_chat_id?: string;
          discord_enabled?: boolean;
          discord_webhook_url?: string;
          notify_on_order?: boolean;
          notify_on_deposit?: boolean;
          notify_on_withdrawal?: boolean;
          notify_on_ticket?: boolean;
          notify_on_low_stock?: boolean;
          card_gateway_enabled?: boolean;
          card_gateway_url?: string;
          card_gateway_partner_id?: string;
          card_gateway_partner_key?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_private_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      unmatched_bank_transfers: {
        Row: {
          id: string;
          provider: string;
          bank_ref: string;
          amount: number;
          transfer_content: string;
          extracted_codes: string[];
          reason: string;
          raw_payload: Json | null;
          status: "unmatched" | "resolved" | "ignored";
          matched_user_id: string | null;
          matched_deposit_id: string | null;
          admin_note: string | null;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          provider: string;
          bank_ref: string;
          amount: number;
          transfer_content?: string;
          extracted_codes?: string[];
          reason?: string;
          raw_payload?: Json | null;
          status?: "unmatched" | "resolved" | "ignored";
          matched_user_id?: string | null;
          matched_deposit_id?: string | null;
          admin_note?: string | null;
          resolved_by?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          provider?: string;
          bank_ref?: string;
          amount?: number;
          transfer_content?: string;
          extracted_codes?: string[];
          reason?: string;
          raw_payload?: Json | null;
          status?: "unmatched" | "resolved" | "ignored";
          matched_user_id?: string | null;
          matched_deposit_id?: string | null;
          admin_note?: string | null;
          resolved_by?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "unmatched_bank_transfers_matched_deposit_id_fkey";
            columns: ["matched_deposit_id"];
            isOneToOne: false;
            referencedRelation: "deposits";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "unmatched_bank_transfers_matched_user_id_fkey";
            columns: ["matched_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "unmatched_bank_transfers_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sepay_webhook_events: {
        Row: {
          id: string;
          provider: "sepay" | "casso";
          external_event_id: string;
          reference_code: string | null;
          gateway: string | null;
          account_number: string | null;
          sub_account: string | null;
          transfer_type: string;
          transfer_amount: number;
          payment_code: string | null;
          transaction_date_vn: string | null;
          status: "received" | "processed" | "unmatched" | "failed";
          verdict: boolean | null;
          outcome: string;
          deposit_id: string | null;
          raw_payload: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          provider: "sepay" | "casso";
          external_event_id: string;
          reference_code?: string | null;
          gateway?: string | null;
          account_number?: string | null;
          sub_account?: string | null;
          transfer_type?: string;
          transfer_amount: number;
          payment_code?: string | null;
          transaction_date_vn?: string | null;
          status?: "received" | "processed" | "unmatched" | "failed";
          verdict?: boolean | null;
          outcome?: string;
          deposit_id?: string | null;
          raw_payload?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          provider?: "sepay" | "casso";
          external_event_id?: string;
          reference_code?: string | null;
          gateway?: string | null;
          account_number?: string | null;
          sub_account?: string | null;
          transfer_type?: string;
          transfer_amount?: number;
          payment_code?: string | null;
          transaction_date_vn?: string | null;
          status?: "received" | "processed" | "unmatched" | "failed";
          verdict?: boolean | null;
          outcome?: string;
          deposit_id?: string | null;
          raw_payload?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sepay_webhook_events_deposit_id_fkey";
            columns: ["deposit_id"];
            isOneToOne: false;
            referencedRelation: "deposits";
            referencedColumns: ["id"];
          },
        ];
      };
      scratch_card_secrets: {
        Row: {
          deposit_id: string;
          user_id: string;
          telco: string;
          card_value: number;
          credit_amount: number;
          rate_percent: number;
          actual_card_value: number | null;
          partner_trans_id: string | null;
          partner_status: string | null;
          serial_number: string;
          card_pin: string | null;
          pin_hash: string | null;
          created_at: string;
        };
        Insert: {
          deposit_id: string;
          user_id: string;
          telco: string;
          card_value: number;
          credit_amount: number;
          rate_percent?: number;
          actual_card_value?: number | null;
          partner_trans_id?: string | null;
          partner_status?: string | null;
          serial_number: string;
          card_pin?: string | null;
          pin_hash?: string | null;
          created_at?: string;
        };
        Update: {
          deposit_id?: string;
          user_id?: string;
          telco?: string;
          card_value?: number;
          credit_amount?: number;
          rate_percent?: number;
          actual_card_value?: number | null;
          partner_trans_id?: string | null;
          partner_status?: string | null;
          serial_number?: string;
          card_pin?: string | null;
          pin_hash?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scratch_card_secrets_deposit_id_fkey";
            columns: ["deposit_id"];
            isOneToOne: true;
            referencedRelation: "deposits";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scratch_card_secrets_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      staff_change_requests: {
        Row: {
          id: string;
          requester_id: string;
          category: "key_pool" | "product" | "order_delivery" | "money_request";
          action_type: string;
          target_type: "product" | "key_pool" | "order" | "deposit" | "user";
          target_id: string | null;
          title: string;
          payload: Json;
          requester_note: string;
          status: "pending" | "processing" | "approved" | "rejected" | "cancelled";
          reviewed_by: string | null;
          reviewed_at: string | null;
          review_note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          requester_id: string;
          category: "key_pool" | "product" | "order_delivery" | "money_request";
          action_type: string;
          target_type: "product" | "key_pool" | "order" | "deposit" | "user";
          target_id?: string | null;
          title: string;
          payload?: Json;
          requester_note?: string;
          status?: "pending" | "processing" | "approved" | "rejected" | "cancelled";
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          requester_id?: string;
          category?: "key_pool" | "product" | "order_delivery" | "money_request";
          action_type?: string;
          target_type?: "product" | "key_pool" | "order" | "deposit" | "user";
          target_id?: string | null;
          title?: string;
          payload?: Json;
          requester_note?: string;
          status?: "pending" | "processing" | "approved" | "rejected" | "cancelled";
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_change_requests_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "staff_change_requests_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sepay_reconcile_state: {
        Row: {
          id: number;
          last_since_id: string | null;
          last_synced_at: string | null;
          last_processed_count: number;
          last_credited_count: number;
          last_error: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          last_since_id?: string | null;
          last_synced_at?: string | null;
          last_processed_count?: number;
          last_credited_count?: number;
          last_error?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          last_since_id?: string | null;
          last_synced_at?: string | null;
          last_processed_count?: number;
          last_credited_count?: number;
          last_error?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      sepay_api_transactions: {
        Row: {
          id: string;
          api_transaction_id: string;
          reference_number: string | null;
          account_number: string | null;
          va_number: string | null;
          payment_code: string | null;
          amount: number;
          transaction_date_vn: string | null;
          outcome: string;
          deposit_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          api_transaction_id: string;
          reference_number?: string | null;
          account_number?: string | null;
          va_number?: string | null;
          payment_code?: string | null;
          amount: number;
          transaction_date_vn?: string | null;
          outcome?: string;
          deposit_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          api_transaction_id?: string;
          reference_number?: string | null;
          account_number?: string | null;
          va_number?: string | null;
          payment_code?: string | null;
          amount?: number;
          transaction_date_vn?: string | null;
          outcome?: string;
          deposit_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sepay_api_transactions_deposit_id_fkey";
            columns: ["deposit_id"];
            isOneToOne: false;
            referencedRelation: "deposits";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      products_public: {
        Row: {
          id: string;
          category_id: string | null;
          name: string;
          slug: string;
          short_description: string;
          description: string;
          price: number;
          original_price: number | null;
          thumbnail_url: string | null;
          gallery_urls: Json;
          badge_text: string | null;
          is_featured: boolean;
          is_visible: boolean;
          is_on_sale: boolean;
          is_demo: boolean;
          sort_order: number;
          sold_count: number;
          available_keys: number;
          in_stock: boolean;
          created_at: string;
          updated_at: string;
          avg_rating: number;
          review_count: number;
          product_mode: ProductMode;
          bypass_url: string | null;
          free_instruction: string;
          free_direct_code: string | null;
          operational_status: OperationalStatus;
          version_label: string;
          download_visibility: DownloadVisibility;
          public_download_url: string | null;
          warranty_label: string;
          pre_purchase_note: string;
          variant_group: string | null;
          variant_label: string;
          variant_sort_order: number;
          hide_from_store_grid: boolean;
          service_fields: Json;
          sla_hours: number | null;
          sla_label: string;
          volume_tiers: Json;
          allow_preorder: boolean;
          flash_sale_price: number | null;
          flash_sale_ends_at: string | null;
          low_stock_threshold: number;
          stock_limit?: number | null;
          product_specs?: Json;
          effective_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      wallet_integrity: {
        Row: {
          user_id: string;
          email: string;
          profile_balance: number;
          ledger_balance: number;
          discrepancy: number;
          has_chain_break: boolean;
        };
        Relationships: [];
      };
    };
    Functions: {
      count_available_keys: {
        Args: { p_product_id: string };
        Returns: number;
      };
      get_all_available_key_counts: {
        Args: Record<string, never>;
        Returns: {
          product_id: string;
          available_keys: number;
        }[];
      };
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_staff_or_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      has_permission: {
        Args: { p_perm: string };
        Returns: boolean;
      };
      purchase_product: {
        Args: {
          p_product_id: string;
          p_quantity: number;
          p_idempotency_key: string;
          p_customer_note?: string;
          p_coupon_code?: string | null;
          p_service_inputs?: Json;
          p_expected_total_amount?: number | null;
        };
        Returns: Json;
      };
      resolve_effective_unit_price: {
        Args: {
          p_base_price: number;
          p_flash_sale_price: number | null;
          p_flash_sale_ends_at: string | null;
          p_volume_tiers: Json;
          p_quantity: number;
          p_now?: string;
        };
        Returns: number;
      };
      validate_and_normalize_service_inputs: {
        Args: {
          p_product_mode: string;
          p_service_fields: Json;
          p_raw_inputs: Json;
        };
        Returns: Json;
      };
      checkout_cart: {
        Args: {
          p_items: Json;
          p_idempotency_key: string;
          p_coupon_code?: string | null;
          p_expected_total_amount?: number | null;
        };
        Returns: Json;
      };
      admin_start_order_processing: {
        Args: { p_order_id: string };
        Returns: Json;
      };
      cancel_overdue_service_order: {
        Args: { p_order_id: string };
        Returns: Json;
      };
      mark_notifications_read: {
        Args: { p_notification_ids?: string[] | null };
        Returns: Json;
      };
      create_withdrawal_request: {
        Args: {
          p_amount: number;
          p_bank_name: string;
          p_account_number: string;
          p_account_holder: string;
          p_user_note?: string;
        };
        Returns: Json;
      };
      cancel_my_withdrawal_request: {
        Args: { p_request_id: string };
        Returns: Json;
      };
      admin_review_withdrawal_request: {
        Args: {
          p_request_id: string;
          p_action: string;
          p_admin_note?: string;
        };
        Returns: Json;
      };
      get_recent_anonymized_sales: {
        Args: { p_limit?: number };
        Returns: RecentAnonymizedSale[];
      };
      get_store_hub_counts: {
        Args: Record<string, never>;
        Returns: Json;
      };
      admin_get_private_alert_settings: {
        Args: Record<string, never>;
        Returns: Json;
      };
      admin_save_private_alert_settings: {
        Args: { p_payload: Json };
        Returns: Json;
      };
      credit_wallet_from_zalopay: {
        Args: {
          p_app_trans_id: string;
          p_zp_trans_id: string;
          p_amount: number;
          p_raw_callback: Json;
        };
        Returns: Json;
      };
      credit_wallet_from_bank_webhook: {
        Args: {
          p_app_trans_id: string;
          p_bank_ref: string;
          p_amount: number;
          p_raw_webhook?: Json | null;
        };
        Returns: Json;
      };
      claim_bank_webhook_event: {
        Args: {
          p_provider: string;
          p_external_event_id: string;
          p_reference_code?: string | null;
          p_gateway?: string | null;
          p_account_number?: string | null;
          p_sub_account?: string | null;
          p_transfer_type?: string;
          p_transfer_amount?: number;
          p_payment_code?: string | null;
          p_transaction_date_vn?: string | null;
          p_raw_payload?: Json | null;
        };
        Returns: Json;
      };
      finalize_bank_webhook_event: {
        Args: {
          p_event_row_id: string;
          p_status: string;
          p_verdict: boolean;
          p_outcome: string;
          p_deposit_id?: string | null;
        };
        Returns: undefined;
      };
      prune_sepay_webhook_retention: {
        Args: Record<string, never>;
        Returns: number;
      };
      admin_adjust_balance: {
        Args: {
          p_target_user_id: string;
          p_amount: number;
          p_reason: string;
          p_is_bonus?: boolean;
        };
        Returns: Json;
      };
      admin_refund_order: {
        Args: {
          p_order_id: string;
          p_reason: string;
          p_revoke_keys?: boolean;
        };
        Returns: Json;
      };
      admin_set_user_ban: {
        Args: {
          p_target_user_id: string;
          p_is_banned: boolean;
          p_reason: string;
        };
        Returns: Json;
      };
      admin_update_user_role: {
        Args: {
          p_target_user_id: string;
          p_role: UserRole;
          p_staff_permissions: Json;
          p_reason: string;
        };
        Returns: Json;
      };
      get_my_order_keys: {
        Args: { p_order_id: string };
        Returns: {
          key_id: string;
          key_value: string;
          status: ProductKeyStatus;
          sold_at: string | null;
          revoked_at: string | null;
          hwid_bound?: boolean;
          hwid_reset_count?: number;
          hwid_last_reset_at?: string | null;
          hwid_next_reset_at?: string | null;
        }[];
      };
      get_my_orders_keys_batch: {
        Args: { p_order_ids: string[] };
        Returns: {
          order_id: string;
          key_id: string;
          key_value: string;
          status: ProductKeyStatus;
          sold_at: string | null;
          revoked_at: string | null;
          hwid_bound?: boolean;
          hwid_reset_count?: number;
          hwid_last_reset_at?: string | null;
          hwid_next_reset_at?: string | null;
        }[];
      };
      has_any_permission: {
        Args: { p_permissions: string[] };
        Returns: boolean;
      };
      admin_replace_order_key: {
        Args: {
          p_order_id: string;
          p_old_key_id: string;
          p_reason?: string;
        };
        Returns: Json;
      };
      admin_get_users_summary_stats: {
        Args: { p_user_ids: string[] };
        Returns: {
          user_id: string;
          total_deposited_vnd: number;
          total_spent_vnd: number;
          completed_orders_count: number;
          pending_orders_count: number;
          total_orders_count: number;
          open_tickets_count: number;
        }[];
      };
      increment_product_sold_count: {
        Args: {
          p_product_id: string;
          p_delta?: number;
        };
        Returns: undefined;
      };
      prune_lean_free_tier_data: {
        Args: {
          p_user_id?: string | null;
          p_include_global?: boolean;
        };
        Returns: undefined;
      };
      admin_import_keys: {
        Args: {
          p_product_id: string;
          p_keys: string[];
        };
        Returns: Json;
      };
      admin_import_pool_keys: {
        Args: {
          p_pool_id: string;
          p_keys: string[];
        };
        Returns: Json;
      };
      get_key_pool_counts: {
        Args: {
          p_pool_ids: string[];
        };
        Returns: {
          pool_id: string;
          available_count: number;
          sold_count: number;
          revoked_count: number;
        }[];
      };
      get_product_rating_summary: {
        Args: { p_product_id: string };
        Returns: {
          avg_rating: number;
          review_count: number;
        }[];
      };
      consume_rate_limit: {
        Args: {
          p_key: string;
          p_limit: number;
          p_window_seconds: number;
        };
        Returns: Json;
      };
      get_admin_dashboard_metrics: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cancel_my_pending_deposit: {
        Args: { p_deposit_id: string };
        Returns: Json;
      };
      bootstrap_initial_admin: {
        Args: {
          p_user_id: string;
          p_expected_email: string;
        };
        Returns: Json;
      };
      get_free_destination_code: {
        Args: { p_slug: string };
        Returns: Json;
      };
      admin_approve_manual_order: {
        Args: {
          p_order_id: string;
          p_delivered_keys: string[];
          p_delivery_note: string;
        };
        Returns: Json;
      };
      create_manual_deposit_request: {
        Args: {
          p_amount: number;
          p_user_note?: string;
          p_checkout_intent?: Json | null;
          p_replace_deposit_id?: string | null;
        };
        Returns: Json;
      };
      is_owner_admin: {
        Args: {
          p_uid?: string;
        };
        Returns: boolean;
      };
      confirm_manual_deposit_transferred: {
        Args: {
          p_deposit_id: string;
        };
        Returns: Json;
      };
      admin_approve_manual_deposit: {
        Args: {
          p_deposit_id: string;
          p_note?: string;
          p_actual_card_value?: number | null;
        };
        Returns: Json;
      };
      admin_save_card_gateway_settings: {
        Args: {
          p_payload: Json;
        };
        Returns: Json;
      };
      settle_scratch_card_from_gateway: {
        Args: {
          p_app_trans_id: string;
          p_gateway_status: number;
          p_actual_card_value?: number | null;
          p_partner_trans_id?: string | null;
          p_message?: string;
          p_raw_callback?: Json | null;
        };
        Returns: Json;
      };
      is_staff_policy_auto: {
        Args: {
          p_domain: string;
        };
        Returns: boolean;
      };
      admin_reject_manual_deposit: {
        Args: {
          p_deposit_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      get_public_direct_code: {
        Args: { p_product_id: string };
        Returns: string | null;
      };
      admin_get_product_free_code: {
        Args: { p_product_id: string };
        Returns: string | null;
      };
      bootstrap_default_admin_account: {
        Args: { p_user_id: string };
        Returns: Json;
      };
      get_public_download_url: {
        Args: { p_product_id: string };
        Returns: string | null;
      };
      admin_get_product_private_fields: {
        Args: { p_product_id: string };
        Returns: Json;
      };
      get_public_hint_coupons: {
        Args: { p_product_id?: string | null };
        Returns: {
          id: string;
          code: string;
          title: string;
          discount_type: CouponDiscountType;
          discount_value: number;
          max_discount_amount: number | null;
          min_order_amount: number;
          product_id: string | null;
          expires_at: string | null;
        }[];
      };
      validate_coupon_preview: {
        Args: {
          p_coupon_code: string;
          p_product_id: string;
          p_quantity: number;
        };
        Returns: Json;
      };
      create_support_ticket: {
        Args: {
          p_category: TicketCategory;
          p_subject: string;
          p_message: string;
          p_order_id?: string | null;
          p_attachment_url?: string | null;
        };
        Returns: Json;
      };
      reply_support_ticket: {
        Args: {
          p_ticket_id: string;
          p_message: string;
          p_attachment_url?: string | null;
        };
        Returns: Json;
      };
      get_public_top_users: {
        Args: { p_limit?: number };
        Returns: {
          rank_position: number;
          username: string;
          completed_orders: number;
          total_items: number;
          tier_label: string;
        }[];
      };
      set_support_ticket_status: {
        Args: {
          p_ticket_id: string;
          p_status: TicketStatus;
        };
        Returns: Json;
      };
      admin_patch_site_settings_section: {
        Args: {
          p_section: string;
          p_patch: Json;
          p_reason?: string;
        };
        Returns: Json;
      };
      record_unmatched_bank_transfer: {
        Args: {
          p_provider: string;
          p_bank_ref: string;
          p_amount: number;
          p_transfer_content?: string;
          p_extracted_codes?: string[];
          p_reason?: string;
          p_matched_deposit_id?: string | null;
          p_matched_user_id?: string | null;
          p_raw_payload?: Json | null;
        };
        Returns: Json;
      };
      admin_resolve_unmatched_transfer: {
        Args: {
          p_transfer_id: string;
          p_action: string;
          p_target_user_id?: string | null;
          p_deposit_id?: string | null;
          p_note?: string;
          p_ignore_matched_deposit?: boolean;
        };
        Returns: Json;
      };
      update_pending_deposit_checkout_intent: {
        Args: {
          p_deposit_id: string;
          p_checkout_intent?: Json | null;
        };
        Returns: Json;
      };
      is_product_hwid_lock_enabled: {
        Args: {
          p_specs: Json | null;
        };
        Returns: boolean;
      };
      verify_license_key: {
        Args: {
          p_key_value: string;
          p_hwid_hash?: string | null;
          p_product_slug?: string | null;
          p_product_id?: string | null;
        };
        Returns: Json;
      };
      create_scratch_card_deposit_request: {
        Args: {
          p_telco: string;
          p_card_value: number;
          p_serial_number: string;
          p_card_pin: string;
          p_user_note?: string;
        };
        Returns: Json;
      };
      member_reset_order_key_hwid: {
        Args: {
          p_order_id: string;
          p_key_id: string;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type PublicTopUserRow =
  Database["public"]["Functions"]["get_public_top_users"]["Returns"][number];

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Category = Database["public"]["Tables"]["categories"]["Row"];
export type Product = Database["public"]["Tables"]["products"]["Row"];
export type ProductPublic = Database["public"]["Views"]["products_public"]["Row"];
export type KeyPool = Database["public"]["Tables"]["key_pools"]["Row"];
export type ProductKey = Database["public"]["Tables"]["product_keys"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type Coupon = Database["public"]["Tables"]["coupons"]["Row"];
export type SupportTicket =
  Database["public"]["Tables"]["support_tickets"]["Row"];
export type SupportTicketMessage =
  Database["public"]["Tables"]["support_ticket_messages"]["Row"];
export type PublicHintCoupon =
  Database["public"]["Functions"]["get_public_hint_coupons"]["Returns"][number];
export type Deposit = Database["public"]["Tables"]["deposits"]["Row"];
export type WalletTransaction =
  Database["public"]["Tables"]["wallet_transactions"]["Row"];
export type Review = Database["public"]["Tables"]["reviews"]["Row"];
export type SiteSettingsRow =
  Database["public"]["Tables"]["site_settings"]["Row"];
export type MusicTrack = Database["public"]["Tables"]["music_tracks"]["Row"];
export type StaffChangeRequest =
  Database["public"]["Tables"]["staff_change_requests"]["Row"];
export type StaffChangeRequestCategory = StaffChangeRequest["category"];
export type StaffChangeRequestStatus = StaffChangeRequest["status"];
export type AdminAuditLog =
  Database["public"]["Tables"]["admin_audit_logs"]["Row"];
export type WalletIntegrityRow =
  Database["public"]["Views"]["wallet_integrity"]["Row"];
export type OrderKeyRow =
  Database["public"]["Functions"]["get_my_order_keys"]["Returns"][number];
export type OrderCost = Database["public"]["Tables"]["order_costs"]["Row"];
export type UserNotification =
  Database["public"]["Tables"]["user_notifications"]["Row"];
export type WithdrawalRequest =
  Database["public"]["Tables"]["withdrawal_requests"]["Row"];
export type UnmatchedBankTransfer =
  Database["public"]["Tables"]["unmatched_bank_transfers"]["Row"];
export type ScratchCardSecret =
  Database["public"]["Tables"]["scratch_card_secrets"]["Row"];
