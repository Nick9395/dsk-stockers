class Api::ItemRequestsController < ApplicationController
  before_action :require_active_user

  def index
    requests = visible_scope.includes(:staff_member, :item, :user).order(requested_on: :desc, id: :desc)
    render json: { item_requests: requests.map { |request| request_json(request) } }
  end

  def show
    request = find_visible
    render json: { item_request: request_json(request) } if request
  end

  def create
    return render_errors(["この操作は記録者だけが実行できます"], status: :forbidden) unless recorder?

    if params[:kind].to_s == "withdrawal"
      request, errors = ItemRequest.withdraw(current_user, params[:target_request_id], request_params)
    else
      request, errors = ItemRequest.submit(current_user, request_params)
    end

    if request
      render json: { item_request: request_json(request) }, status: :created
    else
      render_errors(errors)
    end
  end

  def dismiss
    return render_errors(["この操作は契約者と担当者だけが実行できます"], status: :forbidden) unless master_editor?

    request = find_company_request
    return unless request
    return render_errors(["この依頼は削除できません"]) unless request.dismiss!

    head :no_content
  end

  def confirm_withdrawal
    return render_errors(["この操作は契約者と担当者だけが実行できます"], status: :forbidden) unless master_editor?

    request = find_company_request
    return unless request
    return render_errors(["この取り下げは確認できません"]) unless request.confirm_withdrawal!

    head :no_content
  end

  private

  def recorder?
    current_user.membership&.role == "recorder"
  end

  def master_editor?
    %w[admin editor].include?(current_user.membership&.role)
  end

  def visible_scope
    scope = current_user.company.item_requests.visible
    recorder? ? scope.where(user_id: current_user.id) : scope
  end

  def find_visible
    request = visible_scope.find_by(id: params[:id])
    return request if request

    render_errors(["依頼が見つかりません"], status: :not_found)
    nil
  end

  def find_company_request
    request = current_user.company.item_requests.find_by(id: params[:id])
    return request if request

    render_errors(["依頼が見つかりません"], status: :not_found)
    nil
  end

  def request_params
    {
      kind: params[:kind],
      requested_on: params[:requested_on],
      body: params[:body],
      barcode: params[:barcode],
      staff_member_id: params[:staff_member_id],
      item_id: params[:item_id],
      target_request_id: params[:target_request_id]
    }
  end

  def request_json(request)
    {
      id: request.id,
      kind: request.kind,
      kind_label: request.kind_label,
      requested_on: request.requested_on.iso8601,
      body: request.body,
      barcode: request.barcode,
      item_id: request.item_id,
      item_name: request.item&.name,
      staff_member_id: request.staff_member_id,
      staff_member_name: request.staff_member&.name,
      requester_name: request.user.display_name.presence || request.user.login_id.presence || request.user.email,
      status: request.status,
      withdrawal_on: request.withdrawal_on&.iso8601,
      withdrawal_reason: request.withdrawal_reason
    }
  end
end
