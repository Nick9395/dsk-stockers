class MembershipDepartment < ApplicationRecord
  belongs_to :membership
  belongs_to :department
end
