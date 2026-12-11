class AddTroubleRecords < ActiveRecord::Migration[8.1]
  def up
    change_column_null :movements, :storage_location_id, true
    add_column :movements, :note, :text
    add_reference :movements, :source_movement, foreign_key: { to_table: :movements }
    # 開発中の入庫に付いていた納品トラブルは消す。入庫そのものは残す。
    execute "UPDATE movements SET trouble_reason = NULL WHERE trouble_reason IS NOT NULL"
  end

  def down
    remove_reference :movements, :source_movement, foreign_key: { to_table: :movements }
    remove_column :movements, :note
    change_column_null :movements, :storage_location_id, false
  end
end
