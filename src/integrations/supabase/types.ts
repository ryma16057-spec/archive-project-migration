export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      absences: {
        Row: {
          id: number
          shift_id: number
          stage: string
          worker_id: number
        }
        ComputedFields: never
        Insert: {
          id?: number
          shift_id: number
          stage: string
          worker_id: number
        }
        Update: {
          id?: number
          shift_id?: number
          stage?: string
          worker_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "absences_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absences_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounts: {
        Row: {
          created_at: string
          id: number
          name: string | null
          phone: string
          pin_hash: string
          role: string
          session_version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          name?: string | null
          phone: string
          pin_hash: string
          role: string
          session_version?: number
        }
        Update: {
          created_at?: string
          id?: number
          name?: string | null
          phone?: string
          pin_hash?: string
          role?: string
          session_version?: number
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          account_id: number | null
          body: string
          created_at: string | null
          id: number
          role: string
          shift_id: number | null
          stakeholder_id: number | null
          title: string
          worker_id: number | null
        }
        ComputedFields: never
        Insert: {
          account_id?: number | null
          body: string
          created_at?: string | null
          id?: number
          role: string
          shift_id?: number | null
          stakeholder_id?: number | null
          title: string
          worker_id?: number | null
        }
        Update: {
          account_id?: number | null
          body?: string
          created_at?: string | null
          id?: number
          role?: string
          shift_id?: number | null
          stakeholder_id?: number | null
          title?: string
          worker_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "stakeholders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      payouts: {
        Row: {
          amount: number | null
          id: number
          outcome: string
          paid_at: string | null
          shift_id: number
          stakeholder_id: number
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          id?: number
          outcome: string
          paid_at?: string | null
          shift_id: number
          stakeholder_id: number
        }
        Update: {
          amount?: number | null
          id?: number
          outcome?: string
          paid_at?: string | null
          shift_id?: number
          stakeholder_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "payouts_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "stakeholders"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subs: {
        Row: {
          account_id: number | null
          auth: string
          created_at: string | null
          endpoint: string
          id: number
          p256dh: string
          role: string
          shift_id: number | null
          stakeholder_id: number | null
          worker_id: number | null
        }
        ComputedFields: never
        Insert: {
          account_id?: number | null
          auth: string
          created_at?: string | null
          endpoint: string
          id?: number
          p256dh: string
          role: string
          shift_id?: number | null
          stakeholder_id?: number | null
          worker_id?: number | null
        }
        Update: {
          account_id?: number | null
          auth?: string
          created_at?: string | null
          endpoint?: string
          id?: number
          p256dh?: string
          role?: string
          shift_id?: number | null
          stakeholder_id?: number | null
          worker_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subs_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subs_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "stakeholders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subs_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          account_id: number | null
          created_at: string
          id: number
          role: string
          session_version: number
          shift_id: number | null
          stakeholder_id: number | null
          token_hash: string
          worker_id: number | null
        }
        ComputedFields: never
        Insert: {
          account_id?: number | null
          created_at?: string
          id?: number
          role: string
          session_version?: number
          shift_id?: number | null
          stakeholder_id?: number | null
          token_hash: string
          worker_id?: number | null
        }
        Update: {
          account_id?: number | null
          created_at?: string
          id?: number
          role?: string
          session_version?: number
          shift_id?: number | null
          stakeholder_id?: number | null
          token_hash?: string
          worker_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "stakeholders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          amount: number | null
          code: string
          created_at: string | null
          ended_at: string | null
          foreman_account_id: number | null
          id: number
          outcome: string | null
          stage: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          code: string
          created_at?: string | null
          ended_at?: string | null
          foreman_account_id?: number | null
          id?: number
          outcome?: string | null
          stage?: string
          status?: string
        }
        Update: {
          amount?: number | null
          code?: string
          created_at?: string | null
          ended_at?: string | null
          foreman_account_id?: number | null
          id?: number
          outcome?: string | null
          stage?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_foreman_account_id_fkey"
            columns: ["foreman_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      sign_in_attempts: {
        Row: {
          attempts: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          key: string
          window_start?: string
        }
        Update: {
          attempts?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      stakeholders: {
        Row: {
          account_id: number | null
          code_hash: string
          created_at: string | null
          foreman_account_id: number | null
          id: number
          label: string | null
          phone: string | null
          session_version: number
          type: string
        }
        ComputedFields: never
        Insert: {
          account_id?: number | null
          code_hash: string
          created_at?: string | null
          foreman_account_id?: number | null
          id?: number
          label?: string | null
          phone?: string | null
          session_version?: number
          type: string
        }
        Update: {
          account_id?: number | null
          code_hash?: string
          created_at?: string | null
          foreman_account_id?: number | null
          id?: number
          label?: string | null
          phone?: string | null
          session_version?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "stakeholders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stakeholders_foreman_account_id_fkey"
            columns: ["foreman_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      workers: {
        Row: {
          account_id: number | null
          device_id: string | null
          id: number
          name: string
          nickname: string | null
          phone: string | null
          shift_id: number
          team: string
        }
        ComputedFields: never
        Insert: {
          account_id?: number | null
          device_id?: string | null
          id?: number
          name: string
          nickname?: string | null
          phone?: string | null
          shift_id: number
          team: string
        }
        Update: {
          account_id?: number | null
          device_id?: string | null
          id?: number
          name?: string
          nickname?: string | null
          phone?: string | null
          shift_id?: number
          team?: string
        }
        Relationships: [
          {
            foreignKeyName: "workers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workers_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      return_sign_in_attempt: { Args: { _key: string }; Returns: undefined }
      take_sign_in_attempt: {
        Args: { _key: string; _limit: number; _window: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
