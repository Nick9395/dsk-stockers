class StaffMemberDepartment < ApplicationRecord
  belongs_to :staff_member
  belongs_to :department
end
