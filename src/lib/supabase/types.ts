export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  finance: {
    Tables: {
      client: {
        Row: {
          client_id: number
          client_name: string
          email: string
          auth_user_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          client_id?: number
          client_name: string
          email: string
          auth_user_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          client_id?: number
          client_name?: string
          email?: string
          auth_user_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      account: {
        Row: {
          account_id: number
          account_name: string
          description: string
          client_id: number
          institution_id: number
          transfer_keywords: string[]
          created_at: string
          updated_at: string
        }
        Insert: {
          account_id?: number
          account_name: string
          description: string
          client_id: number
          institution_id: number
          transfer_keywords?: string[]
          created_at?: string
          updated_at?: string
        }
        Update: {
          account_id?: number
          account_name?: string
          description?: string
          client_id?: number
          institution_id?: number
          transfer_keywords?: string[]
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_account_client"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "fk_account_institution"
            columns: ["institution_id"]
            referencedRelation: "institution"
            referencedColumns: ["institution_id"]
          }
        ]
      }
      category: {
        Row: {
          category_id: number
          category_name: string
          client_id: number
          parent_category_id: number | null
          macro_category_id: number | null
          type: Database["finance"]["Enums"]["transaction_type"]
          created_at: string
          updated_at: string
        }
        Insert: {
          category_id?: number
          category_name: string
          client_id: number
          parent_category_id?: number | null
          macro_category_id?: number | null
          type?: Database["finance"]["Enums"]["transaction_type"]
          created_at?: string
          updated_at?: string
        }
        Update: {
          category_id?: number
          category_name?: string
          client_id?: number
          parent_category_id?: number | null
          macro_category_id?: number | null
          type?: Database["finance"]["Enums"]["transaction_type"]
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_category_client"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "fk_category_parent"
            columns: ["parent_category_id"]
            referencedRelation: "category"
            referencedColumns: ["category_id"]
          }
        ]
      }
      classification_rule: {
        Row: {
          rule_id: number
          pattern: string
          category_id: number
          client_id: number
          priority: number
          created_at: string
          updated_at: string
        }
        Insert: {
          rule_id?: number
          pattern: string
          category_id: number
          client_id: number
          priority?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          rule_id?: number
          pattern?: string
          category_id?: number
          client_id?: number
          priority?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "classification_rule_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "category"
            referencedColumns: ["category_id"]
          },
          {
            foreignKeyName: "classification_rule_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      transaction: {
        Row: {
          trans_id: number
          account_id: number
          date: string
          description: string
          amount: number
          type: Database["finance"]["Enums"]["transaction_type"]
          is_provisional: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          trans_id?: number
          account_id: number
          date: string
          description: string
          amount: number
          type: Database["finance"]["Enums"]["transaction_type"]
          is_provisional?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          trans_id?: number
          account_id?: number
          date?: string
          description?: string
          amount?: number
          type?: Database["finance"]["Enums"]["transaction_type"]
          is_provisional?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_transaction_account"
            columns: ["account_id"]
            referencedRelation: "account"
            referencedColumns: ["account_id"]
          }
        ]
      }
      re_category_transaction: {
        Row: {
          trans_id: number
          category_id: number
          created_at: string
          updated_at: string
        }
        Insert: {
          trans_id: number
          category_id: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          trans_id?: number
          category_id?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_recat_trans"
            columns: ["trans_id"]
            referencedRelation: "transaction"
            referencedColumns: ["trans_id"]
          },
          {
            foreignKeyName: "fk_recat_category"
            columns: ["category_id"]
            referencedRelation: "category"
            referencedColumns: ["category_id"]
          }
        ]
      }
      macro_category: {
        Row: {
          macro_category_id: number
          name: string
          slug: string
          display_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          macro_category_id?: number
          name: string
          slug: string
          display_order: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          macro_category_id?: number
          name?: string
          slug?: string
          display_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      goal: {
        Row: {
          goal_id: number
          client_id: number
          macro_category_id: number
          target_percentage: number
          created_at: string
          updated_at: string
        }
        Insert: {
          goal_id?: number
          client_id: number
          macro_category_id: number
          target_percentage: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          goal_id?: number
          client_id?: number
          macro_category_id?: number
          target_percentage?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "goal_client_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "goal_macro_fkey"
            columns: ["macro_category_id"]
            referencedRelation: "macro_category"
            referencedColumns: ["macro_category_id"]
          }
        ]
      }
      period_goal_result: {
        Row: {
          period_goal_id: number
          year: number
          period_index: number
          achieved: boolean
          updated_at: string
        }
        Insert: {
          period_goal_id: number
          year: number
          period_index: number
          achieved: boolean
          updated_at?: string
        }
        Update: {
          period_goal_id?: number
          year?: number
          period_index?: number
          achieved?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "period_goal_result_period_goal_id_fkey"
            columns: ["period_goal_id"]
            referencedRelation: "period_goal"
            referencedColumns: ["period_goal_id"]
          }
        ]
      }
      period_goal: {
        Row: {
          period_goal_id: number
          client_id: number
          macro_category_id: number | null
          category_id: number | null
          period_type: "quarter" | "semester" | "year"
          year: number | null
          period_index: number | null
          kind: "cap" | "target"
          amount: number | null
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          period_goal_id?: number
          client_id: number
          macro_category_id?: number | null
          category_id?: number | null
          period_type: "quarter" | "semester" | "year"
          year?: number | null
          period_index?: number | null
          kind: "cap" | "target"
          amount?: number | null
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          period_goal_id?: number
          client_id?: number
          macro_category_id?: number | null
          category_id?: number | null
          period_type?: "quarter" | "semester" | "year"
          year?: number | null
          period_index?: number | null
          kind?: "cap" | "target"
          amount?: number | null
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "period_goal_client_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "period_goal_macro_fkey"
            columns: ["macro_category_id"]
            referencedRelation: "macro_category"
            referencedColumns: ["macro_category_id"]
          },
          {
            foreignKeyName: "period_goal_category_fkey"
            columns: ["category_id"]
            referencedRelation: "category"
            referencedColumns: ["category_id"]
          }
        ]
      }
      free_spending_plan: {
        Row: {
          free_spending_plan_id: number
          client_id: number
          start_date: string
          monthly_amount: number
          pay_day: number
          daily_estimate: number
          warning_pct: number
          macro_category_ids: number[]
          category_ids: number[]
          created_at: string
          updated_at: string
        }
        Insert: {
          free_spending_plan_id?: number
          client_id: number
          start_date: string
          monthly_amount: number
          pay_day: number
          daily_estimate?: number
          warning_pct?: number
          macro_category_ids?: number[]
          category_ids?: number[]
          created_at?: string
          updated_at?: string
        }
        Update: {
          free_spending_plan_id?: number
          client_id?: number
          start_date?: string
          monthly_amount?: number
          pay_day?: number
          daily_estimate?: number
          warning_pct?: number
          macro_category_ids?: number[]
          category_ids?: number[]
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "free_spending_plan_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      free_spending_month: {
        Row: {
          free_spending_month_id: number
          client_id: number
          month: string
          amount: number
          created_at: string
          updated_at: string
        }
        Insert: {
          free_spending_month_id?: number
          client_id: number
          month: string
          amount: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          free_spending_month_id?: number
          client_id?: number
          month?: string
          amount?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "free_spending_month_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      free_spending_planned: {
        Row: {
          free_spending_planned_id: number
          client_id: number
          date: string
          description: string
          amount: number
          created_at: string
          updated_at: string
        }
        Insert: {
          free_spending_planned_id?: number
          client_id: number
          date: string
          description: string
          amount: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          free_spending_planned_id?: number
          client_id?: number
          date?: string
          description?: string
          amount?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "free_spending_planned_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      institution: {
        Row: {
          institution_id: number
          client_id: number
          name: string
          type: Database["finance"]["Enums"]["institution_type"]
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          institution_id?: number
          client_id: number
          name: string
          type?: Database["finance"]["Enums"]["institution_type"]
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          institution_id?: number
          client_id?: number
          name?: string
          type?: Database["finance"]["Enums"]["institution_type"]
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "institution_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      fixed_income: {
        Row: {
          fixed_income_id: number
          client_id: number
          institution_id: number | null
          name: string
          type: Database["finance"]["Enums"]["fixed_income_type"]
          invested_amount: number
          current_value: number | null
          rate_type: Database["finance"]["Enums"]["rate_type"]
          rate_value: number
          investment_date: string
          maturity_date: string | null
          expected_return: number | null
          is_redeemed: boolean
          redemption_date: string | null
          redemption_amount: number | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          fixed_income_id?: number
          client_id: number
          institution_id?: number | null
          name: string
          type: Database["finance"]["Enums"]["fixed_income_type"]
          invested_amount: number
          current_value?: number | null
          rate_type: Database["finance"]["Enums"]["rate_type"]
          rate_value: number
          investment_date: string
          maturity_date?: string | null
          expected_return?: number | null
          is_redeemed?: boolean
          redemption_date?: string | null
          redemption_amount?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          fixed_income_id?: number
          client_id?: number
          institution_id?: number | null
          name?: string
          type?: Database["finance"]["Enums"]["fixed_income_type"]
          invested_amount?: number
          current_value?: number | null
          rate_type?: Database["finance"]["Enums"]["rate_type"]
          rate_value?: number
          investment_date?: string
          maturity_date?: string | null
          expected_return?: number | null
          is_redeemed?: boolean
          redemption_date?: string | null
          redemption_amount?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixed_income_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "fixed_income_institution_id_fkey"
            columns: ["institution_id"]
            referencedRelation: "institution"
            referencedColumns: ["institution_id"]
          }
        ]
      }
      variable_income: {
        Row: {
          variable_income_id: number
          client_id: number
          institution_id: number | null
          asset_type: Database["finance"]["Enums"]["asset_type"]
          ticker: string
          name: string
          quantity: number
          avg_price: number
          total_invested: number
          current_value: number | null
          investment_date: string
          is_sold: boolean
          sell_date: string | null
          sell_price: number | null
          sell_total: number | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          variable_income_id?: number
          client_id: number
          institution_id?: number | null
          asset_type: Database["finance"]["Enums"]["asset_type"]
          ticker: string
          name: string
          quantity: number
          avg_price: number
          total_invested: number
          current_value?: number | null
          investment_date: string
          is_sold?: boolean
          sell_date?: string | null
          sell_price?: number | null
          sell_total?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          variable_income_id?: number
          client_id?: number
          institution_id?: number | null
          asset_type?: Database["finance"]["Enums"]["asset_type"]
          ticker?: string
          name?: string
          quantity?: number
          avg_price?: number
          total_invested?: number
          current_value?: number | null
          investment_date?: string
          is_sold?: boolean
          sell_date?: string | null
          sell_price?: number | null
          sell_total?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "variable_income_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "variable_income_institution_id_fkey"
            columns: ["institution_id"]
            referencedRelation: "institution"
            referencedColumns: ["institution_id"]
          }
        ]
      }
      real_estate: {
        Row: {
          real_estate_id: number
          client_id: number
          name: string
          property_type: Database["finance"]["Enums"]["property_type"]
          address: string | null
          purchase_date: string
          purchase_price: number
          current_estimated_value: number | null
          is_financed: boolean
          is_rental: boolean
          monthly_rental_income: number | null
          is_sold: boolean
          sell_date: string | null
          sell_price: number | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          real_estate_id?: number
          client_id: number
          name: string
          property_type: Database["finance"]["Enums"]["property_type"]
          address?: string | null
          purchase_date: string
          purchase_price: number
          current_estimated_value?: number | null
          is_financed?: boolean
          is_rental?: boolean
          monthly_rental_income?: number | null
          is_sold?: boolean
          sell_date?: string | null
          sell_price?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          real_estate_id?: number
          client_id?: number
          name?: string
          property_type?: Database["finance"]["Enums"]["property_type"]
          address?: string | null
          purchase_date?: string
          purchase_price?: number
          current_estimated_value?: number | null
          is_financed?: boolean
          is_rental?: boolean
          monthly_rental_income?: number | null
          is_sold?: boolean
          sell_date?: string | null
          sell_price?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "real_estate_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      vehicle: {
        Row: {
          vehicle_id: number
          client_id: number
          name: string
          vehicle_type: Database["finance"]["Enums"]["vehicle_type"]
          brand: string | null
          model: string | null
          year: number | null
          purchase_date: string
          purchase_price: number
          current_estimated_value: number | null
          is_financed: boolean
          is_sold: boolean
          sell_date: string | null
          sell_price: number | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          vehicle_id?: number
          client_id: number
          name: string
          vehicle_type: Database["finance"]["Enums"]["vehicle_type"]
          brand?: string | null
          model?: string | null
          year?: number | null
          purchase_date: string
          purchase_price: number
          current_estimated_value?: number | null
          is_financed?: boolean
          is_sold?: boolean
          sell_date?: string | null
          sell_price?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          vehicle_id?: number
          client_id?: number
          name?: string
          vehicle_type?: Database["finance"]["Enums"]["vehicle_type"]
          brand?: string | null
          model?: string | null
          year?: number | null
          purchase_date?: string
          purchase_price?: number
          current_estimated_value?: number | null
          is_financed?: boolean
          is_sold?: boolean
          sell_date?: string | null
          sell_price?: number | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      liability: {
        Row: {
          liability_id: number
          client_id: number
          institution_id: number | null
          name: string
          type: Database["finance"]["Enums"]["liability_type"]
          original_amount: number
          outstanding_balance: number
          interest_rate: number | null
          interest_rate_period: Database["finance"]["Enums"]["rate_period"] | null
          total_installments: number | null
          paid_installments: number
          installment_amount: number | null
          start_date: string
          end_date: string | null
          real_estate_id: number | null
          vehicle_id: number | null
          is_paid_off: boolean
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          liability_id?: number
          client_id: number
          institution_id?: number | null
          name: string
          type: Database["finance"]["Enums"]["liability_type"]
          original_amount: number
          outstanding_balance: number
          interest_rate?: number | null
          interest_rate_period?: Database["finance"]["Enums"]["rate_period"] | null
          total_installments?: number | null
          paid_installments?: number
          installment_amount?: number | null
          start_date: string
          end_date?: string | null
          real_estate_id?: number | null
          vehicle_id?: number | null
          is_paid_off?: boolean
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          liability_id?: number
          client_id?: number
          institution_id?: number | null
          name?: string
          type?: Database["finance"]["Enums"]["liability_type"]
          original_amount?: number
          outstanding_balance?: number
          interest_rate?: number | null
          interest_rate_period?: Database["finance"]["Enums"]["rate_period"] | null
          total_installments?: number | null
          paid_installments?: number
          installment_amount?: number | null
          start_date?: string
          end_date?: string | null
          real_estate_id?: number | null
          vehicle_id?: number | null
          is_paid_off?: boolean
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "liability_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "liability_institution_id_fkey"
            columns: ["institution_id"]
            referencedRelation: "institution"
            referencedColumns: ["institution_id"]
          },
          {
            foreignKeyName: "liability_real_estate_id_fkey"
            columns: ["real_estate_id"]
            referencedRelation: "real_estate"
            referencedColumns: ["real_estate_id"]
          },
          {
            foreignKeyName: "liability_vehicle_id_fkey"
            columns: ["vehicle_id"]
            referencedRelation: "vehicle"
            referencedColumns: ["vehicle_id"]
          }
        ]
      }
      liability_payment: {
        Row: {
          payment_id: number
          liability_id: number
          client_id: number
          payment_date: string
          amount: number
          principal: number | null
          interest: number | null
          installment_number: number | null
          notes: string | null
          created_at: string
        }
        Insert: {
          payment_id?: number
          liability_id: number
          client_id: number
          payment_date: string
          amount: number
          principal?: number | null
          interest?: number | null
          installment_number?: number | null
          notes?: string | null
          created_at?: string
        }
        Update: {
          payment_id?: number
          liability_id?: number
          client_id?: number
          payment_date?: string
          amount?: number
          principal?: number | null
          interest?: number | null
          installment_number?: number | null
          notes?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "liability_payment_liability_id_fkey"
            columns: ["liability_id"]
            referencedRelation: "liability"
            referencedColumns: ["liability_id"]
          },
          {
            foreignKeyName: "liability_payment_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      housing_settings: {
        Row: {
          client_id: number
          brokerage_pct: number
          purchase_costs_pct: number
          interest_monthly: number
          insurance_monthly: number
          ltv_max: number
          max_installment_gross_pct: number
          max_term_months: number
          gross_income_monthly: number
          partner_net_income_monthly: number
          partner_contribution_monthly: number
          invest_contribution_pct: number
          housing_contribution_pct: number
          net_worth_basis: string
          down_payment_source: string
          condo_iptu_fixed_monthly: number
          condo_iptu_pct_annual: number
          reserve_months: number
          invested_target_pct: number
          investment_return_annual: number
          current_home_appreciation_annual: number
          target_home_appreciation_annual: number
          inflation_annual: number
          car_depreciation_annual: number
          fgts_return_annual: number
          fgts_deposit_pct_gross: number
          current_debt_amortization_monthly: number
          contribution_window_months: number
          salary_cagr_years: number
          outlier_tx_threshold: number
          outlier_month_factor: number
          use_fgts: boolean
          consider_raises: boolean
          salary_growth_mode: string
          salary_growth_annual: number
          ignore_outliers: boolean
          payoff_deadline: string
          condo_iptu_mode: string
          spending_stat: string
          outlier_rule: string
          housing_category_ids: number[]
          target_price: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          client_id: number
          brokerage_pct?: number
          purchase_costs_pct?: number
          interest_monthly?: number
          insurance_monthly?: number
          ltv_max?: number
          max_installment_gross_pct?: number
          max_term_months?: number
          gross_income_monthly?: number
          partner_net_income_monthly?: number
          partner_contribution_monthly?: number
          invest_contribution_pct?: number
          housing_contribution_pct?: number
          net_worth_basis?: string
          down_payment_source?: string
          condo_iptu_fixed_monthly?: number
          condo_iptu_pct_annual?: number
          reserve_months?: number
          invested_target_pct?: number
          investment_return_annual?: number
          current_home_appreciation_annual?: number
          target_home_appreciation_annual?: number
          inflation_annual?: number
          car_depreciation_annual?: number
          fgts_return_annual?: number
          fgts_deposit_pct_gross?: number
          current_debt_amortization_monthly?: number
          contribution_window_months?: number
          salary_cagr_years?: number
          outlier_tx_threshold?: number
          outlier_month_factor?: number
          use_fgts?: boolean
          consider_raises?: boolean
          salary_growth_mode?: string
          salary_growth_annual?: number
          ignore_outliers?: boolean
          payoff_deadline?: string
          condo_iptu_mode?: string
          spending_stat?: string
          outlier_rule?: string
          housing_category_ids?: number[]
          target_price?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          client_id?: number
          brokerage_pct?: number
          purchase_costs_pct?: number
          interest_monthly?: number
          insurance_monthly?: number
          ltv_max?: number
          max_installment_gross_pct?: number
          max_term_months?: number
          gross_income_monthly?: number
          partner_net_income_monthly?: number
          partner_contribution_monthly?: number
          invest_contribution_pct?: number
          housing_contribution_pct?: number
          net_worth_basis?: string
          down_payment_source?: string
          condo_iptu_fixed_monthly?: number
          condo_iptu_pct_annual?: number
          reserve_months?: number
          invested_target_pct?: number
          investment_return_annual?: number
          current_home_appreciation_annual?: number
          target_home_appreciation_annual?: number
          inflation_annual?: number
          car_depreciation_annual?: number
          fgts_return_annual?: number
          fgts_deposit_pct_gross?: number
          current_debt_amortization_monthly?: number
          contribution_window_months?: number
          salary_cagr_years?: number
          outlier_tx_threshold?: number
          outlier_month_factor?: number
          use_fgts?: boolean
          consider_raises?: boolean
          salary_growth_mode?: string
          salary_growth_annual?: number
          ignore_outliers?: boolean
          payoff_deadline?: string
          condo_iptu_mode?: string
          spending_stat?: string
          outlier_rule?: string
          housing_category_ids?: number[]
          target_price?: number | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "housing_settings_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      housing_snapshot: {
        Row: {
          housing_snapshot_id: number
          client_id: number
          snapshot_date: string
          invested_total: number
          liquid_reserve: number
          current_home_value: number
          current_home_debt: number
          car_value: number
          fgts_balance: number
          house_fund: number
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          housing_snapshot_id?: number
          client_id: number
          snapshot_date: string
          invested_total: number
          liquid_reserve: number
          current_home_value: number
          current_home_debt: number
          car_value: number
          fgts_balance: number
          house_fund: number
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          housing_snapshot_id?: number
          client_id?: number
          snapshot_date?: string
          invested_total?: number
          liquid_reserve?: number
          current_home_value?: number
          current_home_debt?: number
          car_value?: number
          fgts_balance?: number
          house_fund?: number
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "housing_snapshot_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      pluggy_account: {
        Row: {
          pluggy_account_id: string
          item_id: string
          client_id: number
          account_id: number | null
          name: string
          type: string
          number: string | null
          import_from: string
          last_synced_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          pluggy_account_id: string
          item_id: string
          client_id: number
          account_id?: number | null
          name: string
          type: string
          number?: string | null
          import_from: string
          last_synced_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          pluggy_account_id?: string
          item_id?: string
          client_id?: number
          account_id?: number | null
          name?: string
          type?: string
          number?: string | null
          import_from?: string
          last_synced_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pluggy_account_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "pluggy_account_account_id_fkey"
            columns: ["account_id"]
            referencedRelation: "account"
            referencedColumns: ["account_id"]
          }
        ]
      }
      pluggy_webhook_event: {
        Row: {
          event_id: string
          event: string
          payload: Json
          status: string
          error: string | null
          received_at: string
          last_attempt_at: string | null
        }
        Insert: {
          event_id: string
          event: string
          payload: Json
          status?: string
          error?: string | null
          received_at?: string
          last_attempt_at?: string | null
        }
        Update: {
          event_id?: string
          event?: string
          payload?: Json
          status?: string
          error?: string | null
          received_at?: string
          last_attempt_at?: string | null
        }
        Relationships: []
      }
      planned_bill: {
        Row: {
          planned_bill_id: number
          client_id: number
          direction: "out" | "in"
          name: string
          amount: number
          due_day: number
          payment: "debit" | "card"
          months: number[]
          start_month: string
          end_month: string | null
          category_id: number | null
          match_text: string | null
          notify: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          planned_bill_id?: number
          client_id: number
          direction: "out" | "in"
          name: string
          amount: number
          due_day: number
          payment?: "debit" | "card"
          months?: number[]
          start_month: string
          end_month?: string | null
          category_id?: number | null
          match_text?: string | null
          notify?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          planned_bill_id?: number
          client_id?: number
          direction?: "out" | "in"
          name?: string
          amount?: number
          due_day?: number
          payment?: "debit" | "card"
          months?: number[]
          start_month?: string
          end_month?: string | null
          category_id?: number | null
          match_text?: string | null
          notify?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planned_bill_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "category"
            referencedColumns: ["category_id"]
          },
          {
            foreignKeyName: "planned_bill_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      planned_bill_month: {
        Row: {
          planned_bill_id: number
          month: string
          amount: number | null
          skipped: boolean
          paid: boolean
          trans_id: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          planned_bill_id: number
          month: string
          amount?: number | null
          skipped?: boolean
          paid?: boolean
          trans_id?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          planned_bill_id?: number
          month?: string
          amount?: number | null
          skipped?: boolean
          paid?: boolean
          trans_id?: number | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planned_bill_month_planned_bill_id_fkey"
            columns: ["planned_bill_id"]
            referencedRelation: "planned_bill"
            referencedColumns: ["planned_bill_id"]
          },
          {
            foreignKeyName: "planned_bill_month_trans_id_fkey"
            columns: ["trans_id"]
            referencedRelation: "transaction"
            referencedColumns: ["trans_id"]
          }
        ]
      }
      month_allocation: {
        Row: {
          month_allocation_id: number
          client_id: number
          month: string
          name: string
          amount: number
          macro_category_ids: number[]
          category_ids: number[]
          created_at: string
          updated_at: string
        }
        Insert: {
          month_allocation_id?: number
          client_id: number
          month: string
          name: string
          amount: number
          macro_category_ids?: number[]
          category_ids?: number[]
          created_at?: string
          updated_at?: string
        }
        Update: {
          month_allocation_id?: number
          client_id?: number
          month?: string
          name?: string
          amount?: number
          macro_category_ids?: number[]
          category_ids?: number[]
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "month_allocation_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      buffer_entry: {
        Row: {
          buffer_entry_id: number
          client_id: number
          date: string
          month: string | null
          amount: number
          note: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          buffer_entry_id?: number
          client_id: number
          date: string
          month?: string | null
          amount: number
          note?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          buffer_entry_id?: number
          client_id?: number
          date?: string
          month?: string | null
          amount?: number
          note?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buffer_entry_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      push_subscription: {
        Row: {
          push_subscription_id: number
          client_id: number
          endpoint: string
          p256dh: string
          auth: string
          created_at: string
          updated_at: string
        }
        Insert: {
          push_subscription_id?: number
          client_id: number
          endpoint: string
          p256dh: string
          auth: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          push_subscription_id?: number
          client_id?: number
          endpoint?: string
          p256dh?: string
          auth?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscription_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      bill_notice: {
        Row: {
          planned_bill_id: number
          month: string
          sent_at: string
        }
        Insert: {
          planned_bill_id: number
          month: string
          sent_at?: string
        }
        Update: {
          planned_bill_id?: number
          month?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_notice_planned_bill_id_fkey"
            columns: ["planned_bill_id"]
            referencedRelation: "planned_bill"
            referencedColumns: ["planned_bill_id"]
          }
        ]
      }
      pluggy_item: {
        Row: {
          item_id: string
          client_id: number
          name: string | null
          investments_synced_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          item_id: string
          client_id: number
          name?: string | null
          investments_synced_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          item_id?: string
          client_id?: number
          name?: string | null
          investments_synced_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pluggy_item_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      investment: {
        Row: {
          investment_id: number
          client_id: number
          item_id: string
          pluggy_investment_id: string
          name: string
          type: string
          subtype: string | null
          asset_class: "fixed" | "variable" | "funds"
          code: string | null
          issuer: string | null
          quantity: number | null
          invested: number | null
          balance: number
          taxes: number | null
          rate: number | null
          rate_type: string | null
          fixed_annual_rate: number | null
          last_month_rate: number | null
          last_year_rate: number | null
          purchase_date: string | null
          due_date: string | null
          position_date: string | null
          is_closed: boolean
          is_hidden: boolean
          replaces_fixed_income_id: number | null
          replaces_variable_income_id: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          investment_id?: number
          client_id: number
          item_id: string
          pluggy_investment_id: string
          name: string
          type: string
          subtype?: string | null
          asset_class: "fixed" | "variable" | "funds"
          code?: string | null
          issuer?: string | null
          quantity?: number | null
          invested?: number | null
          balance: number
          taxes?: number | null
          rate?: number | null
          rate_type?: string | null
          fixed_annual_rate?: number | null
          last_month_rate?: number | null
          last_year_rate?: number | null
          purchase_date?: string | null
          due_date?: string | null
          position_date?: string | null
          is_closed?: boolean
          is_hidden?: boolean
          replaces_fixed_income_id?: number | null
          replaces_variable_income_id?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          investment_id?: number
          client_id?: number
          item_id?: string
          pluggy_investment_id?: string
          name?: string
          type?: string
          subtype?: string | null
          asset_class?: "fixed" | "variable" | "funds"
          code?: string | null
          issuer?: string | null
          quantity?: number | null
          invested?: number | null
          balance?: number
          taxes?: number | null
          rate?: number | null
          rate_type?: string | null
          fixed_annual_rate?: number | null
          last_month_rate?: number | null
          last_year_rate?: number | null
          purchase_date?: string | null
          due_date?: string | null
          position_date?: string | null
          is_closed?: boolean
          is_hidden?: boolean
          replaces_fixed_income_id?: number | null
          replaces_variable_income_id?: number | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "investment_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "investment_item_id_fkey"
            columns: ["item_id"]
            referencedRelation: "pluggy_item"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "investment_replaces_fixed_income_id_fkey"
            columns: ["replaces_fixed_income_id"]
            referencedRelation: "fixed_income"
            referencedColumns: ["fixed_income_id"]
          },
          {
            foreignKeyName: "investment_replaces_variable_income_id_fkey"
            columns: ["replaces_variable_income_id"]
            referencedRelation: "variable_income"
            referencedColumns: ["variable_income_id"]
          }
        ]
      }
      investment_transaction: {
        Row: {
          pluggy_transaction_id: string
          investment_id: number
          date: string
          type: string
          amount: number
          quantity: number | null
          description: string | null
          created_at: string
        }
        Insert: {
          pluggy_transaction_id: string
          investment_id: number
          date: string
          type: string
          amount: number
          quantity?: number | null
          description?: string | null
          created_at?: string
        }
        Update: {
          pluggy_transaction_id?: string
          investment_id?: number
          date?: string
          type?: string
          amount?: number
          quantity?: number | null
          description?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "investment_transaction_investment_id_fkey"
            columns: ["investment_id"]
            referencedRelation: "investment"
            referencedColumns: ["investment_id"]
          }
        ]
      }
      wealth_snapshot: {
        Row: {
          client_id: number
          snapshot_date: string
          fixed: number
          variable: number
          funds: number
          real_estate: number
          vehicles: number
          debts: number
          invested: number
          items: Json
          source: "auto" | "manual"
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          client_id: number
          snapshot_date: string
          fixed?: number
          variable?: number
          funds?: number
          real_estate?: number
          vehicles?: number
          debts?: number
          invested?: number
          items?: Json
          source?: "auto" | "manual"
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          client_id?: number
          snapshot_date?: string
          fixed?: number
          variable?: number
          funds?: number
          real_estate?: number
          vehicles?: number
          debts?: number
          invested?: number
          items?: Json
          source?: "auto" | "manual"
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wealth_snapshot_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
      car_plan: {
        Row: {
          client_id: number
          price: number
          trade_in: number | null
          saved: number
          monthly_saving: number
          monthly_income: number | null
          max_income_pct: number
          purchase_costs_pct: number
          interest_monthly: number
          term_months: number
          insurance_pct_annual: number
          tax_pct_annual: number
          running_monthly: number
          depreciation_annual: number
          price_growth_annual: number
          return_annual: number
          created_at: string
          updated_at: string
        }
        Insert: {
          client_id: number
          price?: number
          trade_in?: number | null
          saved?: number
          monthly_saving?: number
          monthly_income?: number | null
          max_income_pct?: number
          purchase_costs_pct?: number
          interest_monthly?: number
          term_months?: number
          insurance_pct_annual?: number
          tax_pct_annual?: number
          running_monthly?: number
          depreciation_annual?: number
          price_growth_annual?: number
          return_annual?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          client_id?: number
          price?: number
          trade_in?: number | null
          saved?: number
          monthly_saving?: number
          monthly_income?: number | null
          max_income_pct?: number
          purchase_costs_pct?: number
          interest_monthly?: number
          term_months?: number
          insurance_pct_annual?: number
          tax_pct_annual?: number
          running_monthly?: number
          depreciation_annual?: number
          price_growth_annual?: number
          return_annual?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_plan_client_id_fkey"
            columns: ["client_id"]
            referencedRelation: "client"
            referencedColumns: ["client_id"]
          }
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      stage_pluggy_transactions: {
        Args: { p_pluggy_account_id: string; p_rows: Json }
        Returns: { inserted: number; updated: number }[]
      }
      discard_pluggy_transactions: {
        Args: { p_pluggy_account_id: string; p_ids: string[] }
        Returns: number
      }
    }
    Enums: {
      transaction_type: "debit" | "credit" | "transfer"
      institution_type: "bank" | "broker" | "fintech" | "other"
      fixed_income_type: "cdb" | "lci" | "lca" | "tesouro_selic" | "tesouro_ipca" | "tesouro_prefixado" | "debenture" | "cri" | "cra" | "other"
      rate_type: "pre" | "pre_ipca" | "pos_cdi" | "pos_ipca" | "pos_selic"
      asset_type: "stock" | "fii" | "etf" | "crypto" | "bdr" | "other"
      property_type: "apartment" | "house" | "land" | "commercial" | "other"
      vehicle_type: "car" | "motorcycle" | "truck" | "other"
      liability_type: "mortgage" | "vehicle_loan" | "personal_loan" | "credit_card" | "student_loan" | "other"
      rate_period: "monthly" | "yearly"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type FinanceSchema = Database["finance"]

// Helper types for the finance schema
export type Tables<T extends keyof FinanceSchema["Tables"]> = FinanceSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof FinanceSchema["Tables"]> = FinanceSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof FinanceSchema["Tables"]> = FinanceSchema["Tables"][T]["Update"]
export type Enums<T extends keyof FinanceSchema["Enums"]> = FinanceSchema["Enums"][T]
