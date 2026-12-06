class ReplaceReversalWithDeletionLog < ActiveRecord::Migration[8.1]
  def change
    reversible do |dir|
      dir.up do
        execute "DELETE FROM movements WHERE kind = 'reversal'"
      end
    end

    remove_column :movements, :reverses_movement_id, :bigint

    create_table :movement_deletions do |t|
      t.references :company, null: false, foreign_key: true
      t.references :deleted_by, null: false, foreign_key: { to_table: :users }
      t.string :kind, null: false
      t.string :item_name, null: false
      t.decimal :quantity, precision: 12, scale: 3, null: false
      t.datetime :deleted_at, null: false
      t.timestamps
    end
  end
end
