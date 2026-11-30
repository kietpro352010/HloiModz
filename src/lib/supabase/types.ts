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
  | "free_link"
  | "free_direct";
export type OrderFulfillmentMode = "manual" | "auto";
export type ProductKeyStatus = "available" | "sold" | "revoked";
export type OrderStatus = "pending_approval" | "completed" | "refunded";
export type DepositStatus =
  | "pending"
  | "paid"
  | "expired"
  | "failed"
  | "cancelled";
export type WalletTransactionType =
  | "deposit"
  | "purchase"
  | "refund"
  | "admin_credit"
  | "admin_debit";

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
        ];
      };
      product_keys: {
        Row: {
          id: string;
          product_id: string;
          key_value: string;
          status: ProductKeyStatus;
          order_id: string | null;
          sold_to: string | null;
          sold_at: string | null;
          revoked_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          key_value: string;
          status?: ProductKeyStatus;
          order_id?: string | null;
          sold_to?: string | null;
          sold_at?: string | null;
          revoked_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          key_value?: string;
          status?: ProductKeyStatus;
          order_id?: string | null;
          sold_to?: string | null;
          sold_at?: string | null;
          revoked_at?: string | null;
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
            foreignKeyName: "fk_product_keys_order_id";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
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
          total_amount: number;
          status: OrderStatus;
          fulfillment_mode: OrderFulfillmentMode;
          customer_note: string;
          admin_delivery_note: string | null;
          approved_at: string | null;
          approved_by: string | null;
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
          total_amount: number;
          status?: OrderStatus;
          fulfillment_mode?: OrderFulfillmentMode;
          customer_note?: string;
          admin_delivery_note?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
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
          total_amount?: number;
          status?: OrderStatus;
          fulfillment_mode?: OrderFulfillmentMode;
          customer_note?: string;
          admin_delivery_note?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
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
        ];
      };
      deposits: {
        Row: {
          id: string;
          user_id: string;
          provider: string;
          amount: number;
          status: DepositStatus;
          app_trans_id: string;
          zp_trans_id: string | null;
          order_url: string | null;
          qr_code: string | null;
          raw_callback: Json | null;
          error_note: string | null;
          transfer_note: string | null;
          user_note: string | null;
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
          status?: DepositStatus;
          app_trans_id: string;
          zp_trans_id?: string | null;
          order_url?: string | null;
          qr_code?: string | null;
          raw_callback?: Json | null;
          error_note?: string | null;
          transfer_note?: string | null;
          user_note?: string | null;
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
          status?: DepositStatus;
          app_trans_id?: string;
          zp_trans_id?: string | null;
          order_url?: string | null;
          qr_code?: string | null;
          raw_callback?: Json | null;
          error_note?: string | null;
          transfer_note?: string | null;
          user_note?: string | null;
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
        ];
      };
      reviews: {
        Row: {
          id: string;
          product_id: string;
          user_id: string;
          order_id: string;
          rating: number;
          comment: string;
          is_visible: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          user_id: string;
          order_id: string;
          rating: number;
          comment?: string;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          user_id?: string;
          order_id?: string;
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
        Relationships: [];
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
        Relationships: [];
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
        };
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
          p_raw_webhook: Json;
        };
        Returns: Json;
      };
      admin_adjust_balance: {
        Args: {
          p_target_user_id: string;
          p_amount: number;
          p_reason: string;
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
        }[];
      };
      admin_import_keys: {
        Args: {
          p_product_id: string;
          p_keys: string[];
        };
        Returns: Json;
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
          p_user_note: string;
        };
        Returns: Json;
      };
      admin_approve_manual_deposit: {
        Args: {
          p_deposit_id: string;
          p_note: string;
        };
        Returns: Json;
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
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Category = Database["public"]["Tables"]["categories"]["Row"];
export type Product = Database["public"]["Tables"]["products"]["Row"];
export type ProductPublic = Database["public"]["Views"]["products_public"]["Row"];
export type ProductKey = Database["public"]["Tables"]["product_keys"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type Deposit = Database["public"]["Tables"]["deposits"]["Row"];
export type WalletTransaction =
  Database["public"]["Tables"]["wallet_transactions"]["Row"];
export type Review = Database["public"]["Tables"]["reviews"]["Row"];
export type SiteSettingsRow =
  Database["public"]["Tables"]["site_settings"]["Row"];
export type MusicTrack = Database["public"]["Tables"]["music_tracks"]["Row"];
export type AdminAuditLog =
  Database["public"]["Tables"]["admin_audit_logs"]["Row"];
export type WalletIntegrityRow =
  Database["public"]["Views"]["wallet_integrity"]["Row"];
export type OrderKeyRow =
  Database["public"]["Functions"]["get_my_order_keys"]["Returns"][number];
