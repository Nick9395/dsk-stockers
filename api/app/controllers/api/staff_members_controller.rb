class Api::StaffMembersController < Api::CompanyNamesController
  private

  def collection_name
    :staff_members
  end

  def record_name
    :staff_member
  end

  def missing_message
    "職員が見つかりません"
  end
end
