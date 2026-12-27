# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_27_120000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "companies", force: :cascade do |t|
    t.string "code", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["code"], name: "index_companies_on_code", unique: true
  end

  create_table "departments", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "name", null: false
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id", "name"], name: "index_departments_on_active_name", unique: true, where: "(deleted_at IS NULL)"
    t.index ["company_id"], name: "index_departments_on_company_id"
  end

  create_table "devise_invitations", force: :cascade do |t|
    t.string "invitation_token"
    t.datetime "invitation_created_at"
    t.datetime "invitation_sent_at"
    t.datetime "invitation_accepted_at"
    t.datetime "superseded_at"
    t.string "superseded_reason"
    t.datetime "revoked_at"
    t.datetime "resource_created_at"
    t.json "invite_key", default: {}, null: false
    t.string "invite_key_digest", null: false
    t.string "invitable_type"
    t.bigint "invitable_id"
    t.string "invited_by_type"
    t.bigint "invited_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["invitable_type", "invitable_id"], name: "index_devise_invitations_on_invitable"
    t.index ["invitable_type", "invite_key_digest"], name: "index_devise_invitations_on_type_and_invite_key"
    t.index ["invitation_token"], name: "index_devise_invitations_on_invitation_token", unique: true
    t.index ["invited_by_type", "invited_by_id"], name: "index_devise_invitations_on_invited_by"
  end

  create_table "item_requests", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.bigint "user_id", null: false
    t.bigint "staff_member_id"
    t.bigint "item_id"
    t.string "kind", null: false
    t.date "requested_on", null: false
    t.string "body", default: "", null: false
    t.string "barcode"
    t.string "status", default: "open", null: false
    t.date "withdrawal_on"
    t.string "withdrawal_reason", default: "", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id", "status"], name: "index_item_requests_on_company_id_and_status"
    t.index ["company_id"], name: "index_item_requests_on_company_id"
    t.index ["item_id"], name: "index_item_requests_on_item_id"
    t.index ["staff_member_id"], name: "index_item_requests_on_staff_member_id"
    t.index ["user_id"], name: "index_item_requests_on_user_id"
  end

  create_table "items", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "name", null: false
    t.string "kind", null: false
    t.string "unit", null: false
    t.integer "unit_price"
    t.decimal "reorder_point", precision: 12, scale: 3
    t.string "category"
    t.string "management_number"
    t.string "barcode"
    t.text "note"
    t.string "photo_url"
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "tax_rate_name_id", null: false
    t.index ["company_id", "barcode"], name: "index_items_on_active_barcode", unique: true, where: "((deleted_at IS NULL) AND (barcode IS NOT NULL))"
    t.index ["company_id", "name"], name: "index_items_on_active_name", unique: true, where: "(deleted_at IS NULL)"
    t.index ["company_id"], name: "index_items_on_company_id"
    t.index ["tax_rate_name_id"], name: "index_items_on_tax_rate_name_id"
  end

  create_table "membership_departments", force: :cascade do |t|
    t.bigint "membership_id", null: false
    t.bigint "department_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["department_id"], name: "index_membership_departments_on_department_id"
    t.index ["membership_id", "department_id"], name: "index_membership_departments_on_pair", unique: true
    t.index ["membership_id"], name: "index_membership_departments_on_membership_id"
  end

  create_table "memberships", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "company_id", null: false
    t.string "role", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id"], name: "index_memberships_on_company_id"
    t.index ["user_id"], name: "index_memberships_on_user_id", unique: true
  end

  create_table "movement_deletions", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.bigint "deleted_by_id", null: false
    t.string "kind", null: false
    t.string "item_name", null: false
    t.decimal "quantity", precision: 12, scale: 3, null: false
    t.datetime "deleted_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id"], name: "index_movement_deletions_on_company_id"
    t.index ["deleted_by_id"], name: "index_movement_deletions_on_deleted_by_id"
  end

  create_table "movements", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "batch_id", null: false
    t.string "kind", null: false
    t.date "occurred_on", null: false
    t.bigint "item_id", null: false
    t.bigint "storage_location_id"
    t.bigint "department_id"
    t.bigint "purpose_id"
    t.bigint "staff_member_id"
    t.bigint "recorded_by_id", null: false
    t.decimal "quantity", precision: 12, scale: 3, null: false
    t.integer "unit_price", null: false
    t.string "tax_category", null: false
    t.integer "tax_rate", null: false
    t.integer "tax_excluded_amount", null: false
    t.integer "tax_amount", null: false
    t.integer "tax_included_amount", null: false
    t.string "supplier_name"
    t.string "trouble_reason"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.text "note"
    t.bigint "source_movement_id"
    t.index ["company_id", "kind", "occurred_on"], name: "index_movements_on_company_id_and_kind_and_occurred_on"
    t.index ["company_id"], name: "index_movements_on_company_id"
    t.index ["department_id"], name: "index_movements_on_department_id"
    t.index ["item_id", "storage_location_id"], name: "index_movements_on_item_id_and_storage_location_id"
    t.index ["item_id"], name: "index_movements_on_item_id"
    t.index ["purpose_id"], name: "index_movements_on_purpose_id"
    t.index ["recorded_by_id"], name: "index_movements_on_recorded_by_id"
    t.index ["source_movement_id"], name: "index_movements_on_source_movement_id"
    t.index ["staff_member_id"], name: "index_movements_on_staff_member_id"
    t.index ["storage_location_id"], name: "index_movements_on_storage_location_id"
  end

  create_table "purposes", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "name", null: false
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id", "name"], name: "index_purposes_on_active_name", unique: true, where: "(deleted_at IS NULL)"
    t.index ["company_id"], name: "index_purposes_on_company_id"
  end

  create_table "push_subscriptions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.text "endpoint", null: false
    t.string "p256dh", null: false
    t.string "auth", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["endpoint"], name: "index_push_subscriptions_on_endpoint", unique: true
    t.index ["user_id"], name: "index_push_subscriptions_on_user_id"
  end

  create_table "staff_member_departments", force: :cascade do |t|
    t.bigint "staff_member_id", null: false
    t.bigint "department_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["department_id"], name: "index_staff_member_departments_on_department_id"
    t.index ["staff_member_id", "department_id"], name: "index_staff_member_departments_on_pair", unique: true
    t.index ["staff_member_id"], name: "index_staff_member_departments_on_staff_member_id"
  end

  create_table "staff_members", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "name", null: false
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id", "name"], name: "index_staff_members_on_active_name", unique: true, where: "(deleted_at IS NULL)"
    t.index ["company_id"], name: "index_staff_members_on_company_id"
  end

  create_table "storage_locations", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "name", null: false
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id", "name"], name: "index_storage_locations_on_active_name", unique: true, where: "(deleted_at IS NULL)"
    t.index ["company_id"], name: "index_storage_locations_on_company_id"
  end

  create_table "tax_rate_names", force: :cascade do |t|
    t.bigint "company_id", null: false
    t.string "name", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id", "name"], name: "index_tax_rate_names_on_company_id_and_name", unique: true
    t.index ["company_id"], name: "index_tax_rate_names_on_company_id"
  end

  create_table "tax_rates", force: :cascade do |t|
    t.integer "rate", null: false
    t.date "effective_on", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "tax_rate_name_id", null: false
    t.index ["tax_rate_name_id", "effective_on"], name: "index_tax_rates_on_tax_rate_name_id_and_effective_on", unique: true
    t.index ["tax_rate_name_id"], name: "index_tax_rates_on_tax_rate_name_id"
  end

  create_table "users", force: :cascade do |t|
    t.string "email"
    t.string "encrypted_password", default: "", null: false
    t.string "reset_password_token"
    t.datetime "reset_password_sent_at"
    t.integer "failed_attempts", default: 0, null: false
    t.string "unlock_token"
    t.datetime "locked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "login_id"
    t.string "display_name"
    t.datetime "deleted_at"
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["login_id"], name: "index_users_on_login_id"
    t.index ["reset_password_token"], name: "index_users_on_reset_password_token", unique: true
    t.index ["unlock_token"], name: "index_users_on_unlock_token", unique: true
  end

  add_foreign_key "departments", "companies"
  add_foreign_key "item_requests", "companies"
  add_foreign_key "item_requests", "items"
  add_foreign_key "item_requests", "staff_members"
  add_foreign_key "item_requests", "users"
  add_foreign_key "items", "companies"
  add_foreign_key "items", "tax_rate_names"
  add_foreign_key "membership_departments", "departments"
  add_foreign_key "membership_departments", "memberships"
  add_foreign_key "memberships", "companies"
  add_foreign_key "memberships", "users"
  add_foreign_key "movement_deletions", "companies"
  add_foreign_key "movement_deletions", "users", column: "deleted_by_id"
  add_foreign_key "movements", "companies"
  add_foreign_key "movements", "departments"
  add_foreign_key "movements", "items"
  add_foreign_key "movements", "movements", column: "source_movement_id"
  add_foreign_key "movements", "purposes"
  add_foreign_key "movements", "staff_members"
  add_foreign_key "movements", "storage_locations"
  add_foreign_key "movements", "users", column: "recorded_by_id"
  add_foreign_key "purposes", "companies"
  add_foreign_key "push_subscriptions", "users"
  add_foreign_key "staff_member_departments", "departments"
  add_foreign_key "staff_member_departments", "staff_members"
  add_foreign_key "staff_members", "companies"
  add_foreign_key "storage_locations", "companies"
  add_foreign_key "tax_rate_names", "companies"
  add_foreign_key "tax_rates", "tax_rate_names"
end
