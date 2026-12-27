require "test_helper"

class AuthenticationTest < ActionDispatch::IntegrationTest
  include ActiveSupport::Testing::TimeHelpers

  test "招待からログインし、パスワードを再設定できる" do
    _user, token = invite("owner@example.com")

    get "/api/invitation", params: { invitation_token: token }
    assert_response :success
    assert_equal "owner@example.com", response.parsed_body["email"]

    assert_no_difference -> { User.count } do
      put "/api/invitation", params: {
        invitation_token: token,
        company_code: "short",
        password: "password12",
        password_confirmation: "password12"
      }, as: :json
      assert_response :unprocessable_entity
    end

    put "/api/invitation", params: {
      invitation_token: token,
      company_code: " ABCD1234 ",
      password: "password12",
      password_confirmation: "password12",
      email: "other@example.com"
    }, as: :json
    assert_response :success
    assert_equal "owner@example.com", response.parsed_body.dig("user", "email")
    assert_equal "abcd1234", response.parsed_body.dig("user", "company_code")
    assert_equal "owner@example.com", User.last.email
    assert_equal "admin", Membership.last.role

    get "/api/me"
    assert_response :success

    delete "/api/session"
    assert_response :no_content

    post "/api/session", params: { email: "owner@example.com", password: "wrong-password" }, as: :json
    assert_response :unauthorized

    post "/api/session", params: { email: "owner@example.com", password: "password12" }, as: :json
    assert_response :success

    delete "/api/session"
    ActionMailer::Base.deliveries.clear
    post "/api/password", params: { email: "missing@example.com" }, as: :json
    assert_response :success
    assert_empty ActionMailer::Base.deliveries

    post "/api/password", params: { email: "owner@example.com" }, as: :json
    assert_response :success
    reset_token = token_from_last_mail("reset_password_token")

    put "/api/password", params: {
      reset_password_token: reset_token,
      password: "newpassword12",
      password_confirmation: "newpassword12"
    }, as: :json
    assert_response :success

    delete "/api/session"
    post "/api/session", params: { email: "owner@example.com", password: "newpassword12" }, as: :json
    assert_response :success
  end

  test "30分を超えたセッションが残っていても、再ログインできる" do
    _user, token = invite("return@example.com")
    accept(token, "return001")

    travel 31.minutes do
      get "/api/me", as: :json
      assert_response :unauthorized

      post "/api/session", params: { email: "return@example.com", password: "password12" }, as: :json
      assert_response :success
      assert_equal "return@example.com", response.parsed_body.dig("user", "email")

      get "/api/me", as: :json
      assert_response :success
    end
  end

  test "30分を超えたセッションが残っていても、パスワードを再設定できる" do
    _user, token = invite("resetidle@example.com")
    accept(token, "resetidle")
    ActionMailer::Base.deliveries.clear
    post "/api/password", params: { email: "resetidle@example.com" }, as: :json
    assert_response :success
    reset_token = token_from_last_mail("reset_password_token")

    travel 31.minutes do
      put "/api/password", params: {
        reset_password_token: reset_token,
        password: "newpassword12",
        password_confirmation: "newpassword12"
      }, as: :json
      assert_response :success
      assert_equal "resetidle@example.com", response.parsed_body.dig("user", "email")
    end
  end

  test "期限の切れた招待では登録できない" do
    _user, token = invite("late@example.com")

    travel 8.days do
      get "/api/invitation", params: { invitation_token: token }
      assert_response :unprocessable_entity
    end
  end

  test "ログイン失敗が続くとアカウントをロックする" do
    _user, token = invite("lock@example.com")
    accept(token, "lockcode1")
    delete "/api/session"

    20.times do
      post "/api/session", params: { email: "lock@example.com", password: "wrong-password" }, as: :json
      assert_response :unauthorized
    end

    post "/api/session", params: { email: "lock@example.com", password: "password12" }, as: :json
    assert_response :unauthorized
    assert_includes response.parsed_body["errors"], "ログインの失敗が続いたため、アカウントをロックしました"
    assert User.find_by!(email: "lock@example.com").access_locked?
  end

  test "招待と再設定はパスワード確認が一致しないと受け付けない" do
    _user, token = invite("confirm@example.com")
    put "/api/invitation", params: {
      invitation_token: token,
      company_code: "confirm01",
      password: "password12",
      password_confirmation: "password99"
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "パスワード（確認）が一致しません"
    assert_nil User.find_by(email: "confirm@example.com")
    assert_nil Company.find_by(code: "confirm01")

    accept(token, "confirm01")
    delete "/api/session"
    ActionMailer::Base.deliveries.clear
    post "/api/password", params: { email: "confirm@example.com" }, as: :json
    reset_token = token_from_last_mail("reset_password_token")
    put "/api/password", params: {
      reset_password_token: reset_token,
      password: "newpassword12",
      password_confirmation: "newpassword99"
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "パスワード（確認用）とパスワードの入力が一致しません"

    post "/api/session", params: { email: "confirm@example.com", password: "password12" }, as: :json
    assert_response :success
  end

  test "期限の切れた再設定リンクではパスワードを変えられない" do
    _user, token = invite("resetlate@example.com")
    accept(token, "resetlate")
    delete "/api/session"
    ActionMailer::Base.deliveries.clear
    post "/api/password", params: { email: "resetlate@example.com" }, as: :json
    reset_token = token_from_last_mail("reset_password_token")

    travel 7.hours do
      put "/api/password", params: {
        reset_password_token: reset_token,
        password: "newpassword12",
        password_confirmation: "newpassword12"
      }, as: :json
      assert_response :unprocessable_entity
      assert_includes response.parsed_body["errors"], "この再設定リンクは無効です。もう一度メールの送信からやり直してください。"
    end

    post "/api/session", params: { email: "resetlate@example.com", password: "password12" }, as: :json
    assert_response :success
  end

  test "同じ会社コードでは二人目を登録できない" do
    _first, first_token = invite("first@example.com")
    accept(first_token, "warehouse1")

    _second, second_token = invite("second@example.com")
    put "/api/invitation", params: {
      invitation_token: second_token,
      company_code: "warehouse1",
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この会社コードはすでに使われています"
    assert_nil User.find_by(email: "second@example.com")
  end

  private

  def invite(email)
    ActionMailer::Base.deliveries.clear
    user = User.invite!(email: email)
    assert_empty user.errors, user.errors.full_messages.join(", ")
    [user, token_from_last_mail("invitation_token")]
  end

  def accept(token, company_code)
    put "/api/invitation", params: {
      invitation_token: token,
      company_code: company_code,
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :success
  end

  def token_from_last_mail(name)
    mail = ActionMailer::Base.deliveries.last
    body = mail.text_part ? mail.text_part.decoded : mail.body.decoded
    escaped = body[/#{name}=([^&\s]+)/, 1]
    assert escaped, body
    CGI.unescape(escaped)
  end
end
