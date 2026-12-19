class Api::ItemImportsController < ApplicationController
  before_action :require_master_editor

  XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

  def template
    case params[:kind]
    when "xlsx"
      send_data ItemSpreadsheet.xlsx, filename: "物品の様式.xlsx", type: XLSX_TYPE
    when "csv"
      send_data ItemSpreadsheet.csv, filename: "物品の様式.csv", type: "text/csv; charset=utf-8"
    else
      render_errors(["様式の形式を指定してください"])
    end
  end

  def create
    file = params[:file]
    return render_errors(["ファイルを選択してください"]) unless file.respond_to?(:original_filename)

    result = ItemImport.call(current_user.company, file)
    if result.errors.empty?
      render json: { imported_count: result.imported_count }
    else
      render_errors(result.errors)
    end
  end
end
