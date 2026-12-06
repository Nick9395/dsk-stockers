class Api::DepartmentStaffController < ApplicationController
  before_action :require_active_user

  def show
    render json: staff_payload
  end

  def update
    prepared = []
    allowed_ids = manageable.pluck(:id)
    Array(params[:assignments]).each do |row|
      department_id = row[:department_id].to_i
      unless allowed_ids.include?(department_id)
        return render_errors(["この部署の職員は設定できません"])
      end

      staff_ids = Array(row[:staff_member_ids]).map(&:to_i).uniq.reject(&:zero?)
      found = current_user.company.staff_members.active.where(id: staff_ids).pluck(:id)
      if found.size != staff_ids.size
        return render_errors(["職員が見つかりません"])
      end

      prepared << [department_id, found]
    end

    ActiveRecord::Base.transaction do
      prepared.each do |department_id, staff_ids|
        StaffMemberDepartment.where(department_id: department_id).delete_all
        staff_ids.each do |staff_id|
          StaffMemberDepartment.create!(staff_member_id: staff_id, department_id: department_id)
        end
      end
    end
    render json: staff_payload
  end

  private

  def manageable
    departments = current_user.company.departments.active.order(:name, :id)
    return departments if current_user.membership.role == "admin"

    departments.where(id: current_user.membership.department_ids)
  end

  def staff_payload
    staff = current_user.company.staff_members.active.order(:name, :id)
    {
      departments: manageable.map { |department|
        {
          id: department.id,
          name: department.name,
          staff_member_ids: department.staff_members.active.order(:id).pluck(:id)
        }
      },
      staff_members: staff.map { |member| { id: member.id, name: member.name } }
    }
  end
end
