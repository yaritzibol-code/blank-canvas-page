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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_events: {
        Row: {
          created_at: string
          duration_ms: number
          id: string
          label: string | null
          metadata: NonNullable<Json>
          path: string | null
          session_id: string | null
          session_key: string
          step: string | null
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number
          id?: string
          label?: string | null
          metadata?: NonNullable<Json>
          path?: string | null
          session_id?: string | null
          session_key: string
          step?: string | null
          type?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number
          id?: string
          label?: string | null
          metadata?: NonNullable<Json>
          path?: string | null
          session_id?: string | null
          session_key?: string
          step?: string | null
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "activity_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_sessions: {
        Row: {
          created_at: string
          device: string
          ended_at: string | null
          engaged_ms: number
          entry_label: string | null
          entry_path: string
          exit_label: string | null
          exit_path: string | null
          id: string
          is_bounce: boolean
          last_seen_at: string
          onboarding_done: boolean
          onboarding_step: string | null
          plan: string | null
          referrer: string | null
          screen_count: number
          session_key: string
          started_at: string
          updated_at: string
          user_id: string | null
          utm: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device?: string
          ended_at?: string | null
          engaged_ms?: number
          entry_label?: string | null
          entry_path?: string
          exit_label?: string | null
          exit_path?: string | null
          id?: string
          is_bounce?: boolean
          last_seen_at?: string
          onboarding_done?: boolean
          onboarding_step?: string | null
          plan?: string | null
          referrer?: string | null
          screen_count?: number
          session_key: string
          started_at?: string
          updated_at?: string
          user_id?: string | null
          utm?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          device?: string
          ended_at?: string | null
          engaged_ms?: number
          entry_label?: string | null
          entry_path?: string
          exit_label?: string | null
          exit_path?: string | null
          id?: string
          is_bounce?: boolean
          last_seen_at?: string
          onboarding_done?: boolean
          onboarding_step?: string | null
          plan?: string | null
          referrer?: string | null
          screen_count?: number
          session_key?: string
          started_at?: string
          updated_at?: string
          user_id?: string | null
          utm?: NonNullable<Json>
        }
        Relationships: []
      }
      admin_learning_path_review_packets: {
        Row: {
          id: string
          packet: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: string
          packet: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: string
          packet?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      ai_config: {
        Row: {
          id: string
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
          version?: number
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
          version?: number
        }
        Relationships: []
      }
      ai_config_history: {
        Row: {
          created_at: string
          id: string
          key: string
          updated_by: string | null
          value: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          updated_by?: string | null
          value: NonNullable<Json>
          version: number
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          updated_by?: string | null
          value?: NonNullable<Json>
          version?: number
        }
        Relationships: []
      }
      ai_limits: {
        Row: {
          daily_call_limit: number
          daily_token_limit: number
          id: string
          scope: string
          updated_at: string
          updated_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          daily_call_limit?: number
          daily_token_limit?: number
          id?: string
          scope?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Update: {
          daily_call_limit?: number
          daily_token_limit?: number
          id?: string
          scope?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          cost_usd: number | null
          created_at: string
          error_message: string | null
          id: string
          latency_ms: number
          materia: string | null
          model: string
          success: boolean
          tokens_in: number
          tokens_out: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number | null
          created_at?: string
          error_message?: string | null
          id?: string
          latency_ms?: number
          materia?: string | null
          model: string
          success?: boolean
          tokens_in?: number
          tokens_out?: number
          user_id?: string | null
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          error_message?: string | null
          id?: string
          latency_ms?: number
          materia?: string | null
          model?: string
          success?: boolean
          tokens_in?: number
          tokens_out?: number
          user_id?: string | null
        }
        Relationships: []
      }
      app_state: {
        Row: {
          data: NonNullable<Json>
          key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          key: string
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          key?: string
          updated_at?: string
        }
        Relationships: []
      }
      billing_audit: {
        Row: {
          created_at: string
          detail: NonNullable<Json>
          environment: string
          event: string
          id: string
          message: string | null
          ok: boolean
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: NonNullable<Json>
          environment: string
          event: string
          id?: string
          message?: string | null
          ok?: boolean
          source?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: NonNullable<Json>
          environment?: string
          event?: string
          id?: string
          message?: string | null
          ok?: boolean
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          author: string
          category: string
          content: string
          cover_image: string | null
          created_at: string
          cta_link: string | null
          cta_text: string | null
          cta_title: string | null
          excerpt: string
          featured: boolean
          id: string
          published_at: string | null
          reading_time: number
          slug: string
          status: string
          tags: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author?: string
          category?: string
          content?: string
          cover_image?: string | null
          created_at?: string
          cta_link?: string | null
          cta_text?: string | null
          cta_title?: string | null
          excerpt?: string
          featured?: boolean
          id?: string
          published_at?: string | null
          reading_time?: number
          slug: string
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          author?: string
          category?: string
          content?: string
          cover_image?: string | null
          created_at?: string
          cta_link?: string | null
          cta_text?: string | null
          cta_title?: string | null
          excerpt?: string
          featured?: boolean
          id?: string
          published_at?: string | null
          reading_time?: number
          slug?: string
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      client_errors: {
        Row: {
          created_at: string
          id: string
          ip_hash: string | null
          message: string
          route: string | null
          stack: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip_hash?: string | null
          message: string
          route?: string | null
          stack?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          ip_hash?: string | null
          message?: string
          route?: string | null
          stack?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      content: {
        Row: {
          collection: string
          data: NonNullable<Json>
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collection: string
          data: NonNullable<Json>
          id: string
          updated_at?: string
        }
        Update: {
          collection?: string
          data?: NonNullable<Json>
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      disputes: {
        Row: {
          amount: number | null
          charge_id: string | null
          created_at: string
          currency: string | null
          environment: string
          evidence_due_by: string | null
          id: string
          payment_intent_id: string | null
          reason: string | null
          status: string | null
          stripe_dispute_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          charge_id?: string | null
          created_at?: string
          currency?: string | null
          environment: string
          evidence_due_by?: string | null
          id?: string
          payment_intent_id?: string | null
          reason?: string | null
          status?: string | null
          stripe_dispute_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number | null
          charge_id?: string | null
          created_at?: string
          currency?: string | null
          environment?: string
          evidence_due_by?: string | null
          id?: string
          payment_intent_id?: string | null
          reason?: string | null
          status?: string | null
          stripe_dispute_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      evidence_events: {
        Row: {
          created_at: string
          environment: string
          event: string
          id: string
          ip: string | null
          locale: string | null
          metadata: NonNullable<Json>
          referer: string | null
          timezone: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment?: string
          event: string
          id?: string
          ip?: string | null
          locale?: string | null
          metadata?: NonNullable<Json>
          referer?: string | null
          timezone?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          environment?: string
          event?: string
          id?: string
          ip?: string | null
          locale?: string | null
          metadata?: NonNullable<Json>
          referer?: string | null
          timezone?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      fp_alerts: {
        Row: {
          created_at: string
          detalle: NonNullable<Json>
          id: string
          mensaje: string
          revisada: boolean
          tipo: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalle?: NonNullable<Json>
          id?: string
          mensaje: string
          revisada?: boolean
          tipo: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          detalle?: NonNullable<Json>
          id?: string
          mensaje?: string
          revisada?: boolean
          tipo?: string
          user_id?: string | null
        }
        Relationships: []
      }
      fp_backfill_requests: {
        Row: {
          completed_at: string | null
          key: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          key: string
          requested_at?: string
        }
        Update: {
          completed_at?: string | null
          key?: string
          requested_at?: string
        }
        Relationships: []
      }
      fp_balances: {
        Row: {
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fp_community_profiles: {
        Row: {
          callsign: string | null
          folio: string
          logros: number
          privacidad: string
          privacidad_elegida: boolean
          racha_actual: number
          racha_max: number
          tutorial_oculto: boolean
          tutorial_visto: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          callsign?: string | null
          folio: string
          logros?: number
          privacidad?: string
          privacidad_elegida?: boolean
          racha_actual?: number
          racha_max?: number
          tutorial_oculto?: boolean
          tutorial_visto?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          callsign?: string | null
          folio?: string
          logros?: number
          privacidad?: string
          privacidad_elegida?: boolean
          racha_actual?: number
          racha_max?: number
          tutorial_oculto?: boolean
          tutorial_visto?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fp_compass_batches: {
        Row: {
          id: string
          started_at: string
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          started_at?: string
          state?: string
          user_id: string
        }
        Update: {
          id?: string
          started_at?: string
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      fp_practice_activation: {
        Row: {
          activated_at: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          activated_at?: string
          singleton?: boolean
        }
        Update: {
          activated_at?: string
          singleton?: boolean
        }
        Relationships: []
      }
      fp_practice_runs: {
        Row: {
          audio_hash: string | null
          closed_at: string | null
          completed_at: string | null
          config: NonNullable<Json>
          connected_at: string | null
          debrief: Json | null
          id: string
          kind: string
          module_id: string | null
          result: Json | null
          simulacro_id: string | null
          started_at: string
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audio_hash?: string | null
          closed_at?: string | null
          completed_at?: string | null
          config: NonNullable<Json>
          connected_at?: string | null
          debrief?: Json | null
          id?: string
          kind: string
          module_id?: string | null
          result?: Json | null
          simulacro_id?: string | null
          started_at?: string
          state?: string
          user_id: string
        }
        Update: {
          audio_hash?: string | null
          closed_at?: string | null
          completed_at?: string | null
          config?: NonNullable<Json>
          connected_at?: string | null
          debrief?: Json | null
          id?: string
          kind?: string
          module_id?: string | null
          result?: Json | null
          simulacro_id?: string | null
          started_at?: string
          state?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fp_practice_runs_simulacro_id_fkey"
            columns: ["simulacro_id"]
            isOneToOne: false
            referencedRelation: "fp_compass_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      fp_rules: {
        Row: {
          categoria: string
          enabled: boolean
          key: string
          label: string
          orden: number
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          categoria: string
          enabled?: boolean
          key: string
          label: string
          orden?: number
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          categoria?: string
          enabled?: boolean
          key?: string
          label?: string
          orden?: number
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      fp_rules_history: {
        Row: {
          created_at: string
          id: string
          key: string
          new_value: NonNullable<Json>
          old_value: NonNullable<Json>
          updated_by: string | null
          updated_by_email: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          new_value?: NonNullable<Json>
          old_value?: NonNullable<Json>
          updated_by?: string | null
          updated_by_email?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          new_value?: NonNullable<Json>
          old_value?: NonNullable<Json>
          updated_by?: string | null
          updated_by_email?: string | null
        }
        Relationships: []
      }
      fp_transactions: {
        Row: {
          activity_id: string | null
          activity_label: string
          activity_type: string
          amount: number
          created_at: string
          detail: string | null
          event_key: string
          id: string
          kind: string
          metadata: NonNullable<Json>
          occurred_at: string
          program: string | null
          reverses_id: string | null
          rule_key: string
          rule_snapshot: NonNullable<Json>
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          activity_label?: string
          activity_type: string
          amount?: number
          created_at?: string
          detail?: string | null
          event_key: string
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          program?: string | null
          reverses_id?: string | null
          rule_key: string
          rule_snapshot?: NonNullable<Json>
          status?: string
          user_id: string
        }
        Update: {
          activity_id?: string | null
          activity_label?: string
          activity_type?: string
          amount?: number
          created_at?: string
          detail?: string | null
          event_key?: string
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          program?: string | null
          reverses_id?: string | null
          rule_key?: string
          rule_snapshot?: NonNullable<Json>
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      health_checks: {
        Row: {
          check_key: string
          created_at: string
          detail: NonNullable<Json>
          duration_ms: number
          environment: string
          id: string
          message: string | null
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          check_key: string
          created_at?: string
          detail?: NonNullable<Json>
          duration_ms?: number
          environment?: string
          id?: string
          message?: string | null
          ok?: boolean
        }
        Update: {
          check_key?: string
          created_at?: string
          detail?: NonNullable<Json>
          duration_ms?: number
          environment?: string
          id?: string
          message?: string | null
          ok?: boolean
        }
        Relationships: []
      }
      mp_content: {
        Row: {
          keys: NonNullable<Json>
          match_id: string
          questions: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          keys?: NonNullable<Json>
          match_id: string
          questions?: NonNullable<Json>
        }
        Update: {
          keys?: NonNullable<Json>
          match_id?: string
          questions?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "mp_content_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "mp_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_events: {
        Row: {
          created_at: string
          from_slot: number
          id: number
          match_id: string
          outcome: string
          power: string
          to_slot: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_slot: number
          id?: number
          match_id: string
          outcome?: string
          power: string
          to_slot: number
        }
        Update: {
          created_at?: string
          from_slot?: number
          id?: number
          match_id?: string
          outcome?: string
          power?: string
          to_slot?: number
        }
        Relationships: [
          {
            foreignKeyName: "mp_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "mp_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_matches: {
        Row: {
          code: string | null
          config: NonNullable<Json>
          created_at: string
          deadline: string | null
          finished_at: string | null
          id: string
          kind: string
          queue: string
          ranked: boolean
          result: Json | null
          starts_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          config?: NonNullable<Json>
          created_at?: string
          deadline?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          queue: string
          ranked?: boolean
          result?: Json | null
          starts_at?: string | null
          status?: string
        }
        Update: {
          code?: string | null
          config?: NonNullable<Json>
          created_at?: string
          deadline?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          queue?: string
          ranked?: boolean
          result?: Json | null
          starts_at?: string | null
          status?: string
        }
        Relationships: []
      }
      mp_players: {
        Row: {
          brain: Json | null
          created_at: string
          ident: NonNullable<Json>
          match_id: string
          rev: number
          slot: number
          state: NonNullable<Json>
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          brain?: Json | null
          created_at?: string
          ident?: NonNullable<Json>
          match_id: string
          rev?: number
          slot: number
          state?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          brain?: Json | null
          created_at?: string
          ident?: NonNullable<Json>
          match_id?: string
          rev?: number
          slot?: number
          state?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mp_players_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "mp_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_queue: {
        Row: {
          bot_at: string
          enqueued_at: string
          mmr: number
          queue: string
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bot_at: string
          enqueued_at?: string
          mmr?: number
          queue: string
          seen_at?: string
          user_id: string
        }
        Update: {
          bot_at?: string
          enqueued_at?: string
          mmr?: number
          queue?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mp_ratings: {
        Row: {
          bonus_day: string | null
          day_streak: number
          draws: number
          games: number
          last_day: string | null
          losses: number
          mmr: number
          peak_rp: number
          rp: number
          season: string | null
          streak: number
          updated_at: string
          user_id: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          bonus_day?: string | null
          day_streak?: number
          draws?: number
          games?: number
          last_day?: string | null
          losses?: number
          mmr?: number
          peak_rp?: number
          rp?: number
          season?: string | null
          streak?: number
          updated_at?: string
          user_id: string
          wins?: number
        }
        Update: {
          bonus_day?: string | null
          day_streak?: number
          draws?: number
          games?: number
          last_day?: string | null
          losses?: number
          mmr?: number
          peak_rp?: number
          rp?: number
          season?: string | null
          streak?: number
          updated_at?: string
          user_id?: string
          wins?: number
        }
        Relationships: []
      }
      mp_seasons: {
        Row: {
          closed_at: string
          games: number
          peak_rp: number
          rp: number
          season: string
          user_id: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          games?: number
          peak_rp?: number
          rp?: number
          season: string
          user_id: string
          wins?: number
        }
        Update: {
          closed_at?: string
          games?: number
          peak_rp?: number
          rp?: number
          season?: string
          user_id?: string
          wins?: number
        }
        Relationships: []
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: string
          read_at?: string
          user_id?: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          audience: string
          body: string
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          ends_at: string | null
          id: string
          kind: string
          recipients: string[]
          report_id: string | null
          starts_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          body: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          ends_at?: string | null
          id?: string
          kind?: string
          recipients?: string[]
          report_id?: string | null
          starts_at?: string
          title?: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          ends_at?: string | null
          id?: string
          kind?: string
          recipients?: string[]
          report_id?: string | null
          starts_at?: string
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          data: NonNullable<Json>
          email: string
          id: string
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          email: string
          id: string
          role?: string
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          email?: string
          id?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      rag_chunks: {
        Row: {
          content: string
          created_at: string
          embedding: string
          id: string
          materia: string | null
          metadata: NonNullable<Json>
          source_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          embedding: string
          id?: string
          materia?: string | null
          metadata?: NonNullable<Json>
          source_id: string
          source_type: string
        }
        Update: {
          content?: string
          created_at?: string
          embedding?: string
          id?: string
          materia?: string | null
          metadata?: NonNullable<Json>
          source_id?: string
          source_type?: string
        }
        Relationships: []
      }
      reminder_events: {
        Row: {
          created_at: string
          id: string
          payload: NonNullable<Json>
          reminder_id: string
          scheduled_for: string
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          reminder_id: string
          scheduled_for: string
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          reminder_id?: string
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      report_admin_notes: {
        Row: {
          notes: string
          report_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          notes?: string
          report_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          notes?: string
          report_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reports: {
        Row: {
          data: NonNullable<Json>
          id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          data?: NonNullable<Json>
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      rtari_grabaciones: {
        Row: {
          cost_usd: number | null
          created_at: string
          duration_sec: number
          id: string
          local_session_id: string | null
          model: string | null
          nivel: string | null
          nivel_global: number | null
          preguntas: number
          session_id: string
          storage_path: string | null
          user_id: string
          voice: string | null
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number | null
          created_at?: string
          duration_sec?: number
          id?: string
          local_session_id?: string | null
          model?: string | null
          nivel?: string | null
          nivel_global?: number | null
          preguntas?: number
          session_id: string
          storage_path?: string | null
          user_id: string
          voice?: string | null
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          duration_sec?: number
          id?: string
          local_session_id?: string | null
          model?: string | null
          nivel?: string | null
          nivel_global?: number | null
          preguntas?: number
          session_id?: string
          storage_path?: string | null
          user_id?: string
          voice?: string | null
        }
        Relationships: []
      }
      rtari_movimientos: {
        Row: {
          created_at: string
          detalle: NonNullable<Json>
          id: string
          ref: string | null
          segundos: number
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalle?: NonNullable<Json>
          id?: string
          ref?: string | null
          segundos: number
          tipo: string
          user_id: string
        }
        Update: {
          created_at?: string
          detalle?: NonNullable<Json>
          id?: string
          ref?: string | null
          segundos?: number
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      rtari_saldo: {
        Row: {
          ciclo: string
          segundos_comprados: number
          segundos_incluidos: number
          segundos_incluidos_usados: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ciclo: string
          segundos_comprados?: number
          segundos_incluidos?: number
          segundos_incluidos_usados?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          ciclo?: string
          segundos_comprados?: number
          segundos_incluidos?: number
          segundos_incluidos_usados?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          environment: string
          error_message: string | null
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          received_at: string
          status: string
          stripe_customer_id: string | null
          stripe_event_id: string
          stripe_subscription_id: string | null
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          environment: string
          error_message?: string | null
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_event_id: string
          stripe_subscription_id?: string | null
          type: string
          user_id?: string | null
        }
        Update: {
          environment?: string
          error_message?: string | null
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_event_id?: string
          stripe_subscription_id?: string | null
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_state: {
        Row: {
          collection: string
          data: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          collection: string
          data: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          collection?: string
          data?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      yaris_messages: {
        Row: {
          created_at: string
          error_message: string | null
          fuente: string
          id: string
          latency_ms: number
          materia: string | null
          pre_answer: boolean
          pregunta: string
          question_text: string | null
          respuesta: string
          seccion: string | null
          success: boolean
          tokens_in: number
          tokens_out: number
          tono: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          fuente?: string
          id?: string
          latency_ms?: number
          materia?: string | null
          pre_answer?: boolean
          pregunta?: string
          question_text?: string | null
          respuesta?: string
          seccion?: string | null
          success?: boolean
          tokens_in?: number
          tokens_out?: number
          tono?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          fuente?: string
          id?: string
          latency_ms?: number
          materia?: string | null
          pre_answer?: boolean
          pregunta?: string
          question_text?: string | null
          respuesta?: string
          seccion?: string | null
          success?: boolean
          tokens_in?: number
          tokens_out?: number
          tono?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_activity_by_screen: {
        Args: { days_back?: number }
        Returns: {
          avg_ms: number
          bounce_rate: number
          bounces: number
          entries: number
          exits: number
          label: string
          path: string
          views: number
        }[]
      }
      admin_activity_funnel: {
        Args: { days_back?: number }
        Returns: {
          people: number
          sessions: number
          step: string
        }[]
      }
      admin_activity_overview: { Args: { days_back?: number }; Returns: Json }
      admin_activity_user_timeline: {
        Args: { max_rows?: number; target_user: string }
        Returns: {
          created_at: string
          duration_ms: number
          label: string
          metadata: Json
          path: string
          step: string
          type: string
        }[]
      }
      admin_activity_users: {
        Args: { days_back?: number; max_rows?: number }
        Returns: {
          bounces: number
          email: string
          engaged_ms: number
          last_label: string
          last_path: string
          last_seen: string
          nombre: string
          onboarding_done: boolean
          plan: string
          screens: number
          sessions: number
          user_id: string
        }[]
      }
      admin_ai_daily: {
        Args: { days_back?: number }
        Returns: {
          avg_latency_ms: number
          calls: number
          cost_usd: number
          day: string
          errors: number
          tokens_in: number
          tokens_in_est: number
          tokens_out: number
          tokens_out_est: number
        }[]
      }
      admin_ai_stats: { Args: { hours_back?: number }; Returns: Json }
      admin_lamina_cobertura: {
        Args: Record<PropertyKey, never>
        Returns: {
          bucket: string
          con_lamina: number
          fuente: string
          laminas_distintas: number
          laminas_existentes: number
          preguntas: number
        }[]
      }
      admin_mrr: { Args: { check_env?: string }; Returns: number }
      admin_mrr_daily: {
        Args: { check_env?: string; days_back?: number }
        Returns: {
          active_count: number
          day: string
          mrr: number
        }[]
      }
      admin_plan_drift: {
        Args: { check_env?: string }
        Returns: {
          current_period_end: string
          email: string
          kind: string
          profile_plan: string
          sub_status: string
          user_id: string
        }[]
      }
      admin_platform_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_presencia_reciente: {
        Args: { minutes_back?: number }
        Returns: {
          email: string
          label: string
          last_seen: string
          nombre: string
          path: string
          plan: string
          role: string
          started_at: string
          user_id: string
        }[]
      }
      admin_pro_stats: { Args: { check_env?: string }; Returns: Json }
      admin_resumen: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_rtari_stats: { Args: { days_back?: number }; Returns: Json }
      admin_stripe_event_stats: { Args: { hours_back?: number }; Returns: Json }
      fp_begin_compass: {
        Args: {
          p_batch?: string
          p_config: Json
          p_new_batch?: boolean
          p_user: string
        }
        Returns: Json
      }
      fp_economy: { Args: Record<PropertyKey, never>; Returns: Json }
      fp_finish_practice: {
        Args: {
          p_audio_hash?: string
          p_id: string
          p_result: Json
          p_user: string
        }
        Returns: Json
      }
      fp_leaderboard: {
        Args: { p_metric: string; p_period: string }
        Returns: {
          actividades: number
          avatar: string
          callsign: string
          folio: string
          nombre: string
          posicion: number
          primer_at: string
          privacidad: string
          user_id: string
          valor: number
        }[]
      }
      fp_mark_practice: {
        Args: { p_action: string; p_id: string; p_user: string }
        Returns: boolean
      }
      fp_reconcile_balance: { Args: { p_user: string }; Returns: number }
      get_atp_fixed_wing_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          capitulo: number
          fuente: string
          materia: string
          total: number
        }[]
      }
      get_bank_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          capitulo: number
          fuente: string
          materia: string
          total: number
        }[]
      }
      get_bank_questions: {
        Args: {
          p_caps?: number[]
          p_fuentes?: string[]
          p_ids?: string[]
          p_limit?: number
          p_materias?: string[]
          p_offset?: number
          p_ordered?: boolean
          p_scope?: string
        }
        Returns: Json[]
      }
      has_active_subscription: {
        Args: { check_env?: string; user_uuid: string }
        Returns: boolean
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_admin_ctx: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_atp_helicopter: { Args: { q: Json }; Returns: boolean }
      match_rag_chunks: {
        Args: {
          match_count?: number
          materia_filter?: string
          query_embedding: string
        }
        Returns: {
          content: string
          id: string
          materia: string
          metadata: Json
          similarity: number
          source_id: string
          source_type: string
        }[]
      }
      mp_finish: {
        Args: { p_match: string; p_ratings: Json; p_result: Json }
        Returns: boolean
      }
      mp_join_lobby: {
        Args: {
          p_cap_ms: number
          p_config: Json
          p_i2: Json
          p_keys: Json
          p_match: string
          p_questions: Json
          p_s1: Json
          p_s2: Json
          p_start_ms: number
          p_user: string
        }
        Returns: Json
      }
      mp_matchmake: {
        Args: {
          p_bot_ms: number
          p_mmr: number
          p_queue: string
          p_user: string
        }
        Returns: Json
      }
      mp_open_lobby: {
        Args: {
          p_code: string
          p_ident: Json
          p_kind: string
          p_queue: string
          p_user: string
        }
        Returns: string
      }
      mp_open_match: {
        Args: {
          p_brain: Json
          p_cap_ms: number
          p_config: Json
          p_i1: Json
          p_i2: Json
          p_keys: Json
          p_kind: string
          p_questions: Json
          p_queue: string
          p_s1: Json
          p_s2: Json
          p_start_ms: number
          p_u1: string
          p_u2: string
        }
        Returns: Json
      }
      mp_pick_questions: {
        Args: {
          p_bank: string
          p_dist?: Json
          p_fuentes?: string[]
          p_limit: number
        }
        Returns: Json[]
      }
      mp_roll_season: {
        Args: { p_season: string; p_user: string }
        Returns: boolean
      }
      plan_mrr_amount: { Args: { p_price_id: string }; Returns: number }
      rtari_acreditar_compra: {
        Args: {
          p_detalle?: Json
          p_ref: string
          p_segundos: number
          p_user: string
        }
        Returns: number
      }
      rtari_asegurar_ciclo: {
        Args: { p_ciclo: string; p_segundos_incluidos: number; p_user: string }
        Returns: {
          ciclo: string
          segundos_comprados: number
          segundos_incluidos: number
          segundos_incluidos_usados: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "rtari_saldo"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rtari_consumir: {
        Args: {
          p_detalle?: Json
          p_ref?: string
          p_segundos: number
          p_user: string
        }
        Returns: number
      }
      rtari_devolver: {
        Args: {
          p_detalle?: Json
          p_ref?: string
          p_segundos_comprados: number
          p_segundos_incluidos: number
          p_user: string
        }
        Returns: number
      }
      seed_content: {
        Args: { p_collection: string; p_items: Json }
        Returns: number
      }
      user_data_sync_status: { Args: { check_env?: string }; Returns: Json }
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
