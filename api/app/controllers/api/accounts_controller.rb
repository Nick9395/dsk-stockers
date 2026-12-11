class Api::AccountsController < ApplicationController
  before_action :require_admin

  def index
    render json: accounts_payload
  end

  def show
    user = find_active_account
    render json: { account: account_json(user) } if user
  end

  def create
    user, messages = User.create_staff(
      company: current_user.company,
      role: params[:role].to_s,
      login_id: params[:login_id],
      display_name: params[:display_name],
      password: params[:password],
      password_confirmation: params[:password_confirmation]
    )
    if user
      render json: { account: account_json(user) }, status: :created
    else
      render_errors(messages)
    end
  end

  def update
    user = find_active_account
    return unless user

    messages = apply_changes(user)
    departments = department_change
    messages.concat(departments[:errors])
    if messages.any?
      render_errors(messages)
      return
    end

    User.transaction do
      user.save!
      replace_departments(user, departments[:ids]) if departments[:present]
    end
    render json: { account: account_json(user.reload) }
  rescue ActiveRecord::RecordInvalid
    render_errors(user.errors.map(&:full_message))
  end

  def destroy
    user = find_active_account
    return unless user

    if user.membership.role == "admin"
      return render_errors(["契約者のアカウントは削除できません"])
    end

    user.update!(deleted_at: Time.current)
    head :no_content
  end

  private

  def find_active_account
    user = current_user.company.active_users.includes(membership: :departments).find_by(id: params[:id])
    unless user
      render_errors(["アカウントが見つかりません"], status: :not_found)
      return nil
    end
    user
  end

  def apply_changes(user)
    messages = []
    user.display_name = params[:display_name] if params.key?(:display_name)

    if params.key?(:password) || params.key?(:password_confirmation)
      if user.membership.role == "admin"
        messages << "契約者のパスワードは、ログイン中の本人が変更します"
      else
        messages.concat(User.password_issue_messages(params[:password], params[:password_confirmation]))
        if messages.empty?
          user.password = params[:password]
          user.password_confirmation = params[:password_confirmation]
        end
      end
    end
    messages
  end

  def department_change
    return { present: false, ids: [], errors: [] } unless params.key?(:department_ids)

    ids = Array(params[:department_ids]).map(&:to_i).uniq.reject(&:zero?)
    found = current_user.company.departments.active.where(id: ids).pluck(:id)
    if found.size != ids.size
      return { present: true, ids: [], errors: ["所属部署に、使えない部署が含まれています"] }
    end

    { present: true, ids: found, errors: [] }
  end

  def replace_departments(user, ids)
    membership = user.membership
    membership.membership_departments.where.not(department_id: ids).delete_all
    membership.membership_departments.reset
    (ids - membership.department_ids).each do |department_id|
      membership.membership_departments.create!(department_id: department_id)
    end
  end

  def accounts_payload
    # 契約者を先頭に固定し、ほかは作成順（id順）で並べる。
    accounts = current_user.company.active_users.includes(membership: :departments).sort_by do |user|
      [user.membership.role == "admin" ? 0 : 1, user.id]
    end
    {
      accounts: accounts.map { |user| account_json(user) },
      limit: Company.account_limit,
      active_count: accounts.size,
      login_url: FrontendUrl.join("/login/#{current_user.company.code}")
    }
  end
end
