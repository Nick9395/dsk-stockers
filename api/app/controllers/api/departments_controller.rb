class Api::DepartmentsController < Api::CompanyNamesController
  private

  def collection_name
    :departments
  end

  def record_name
    :department
  end

  def missing_message
    "部署が見つかりません"
  end
end
