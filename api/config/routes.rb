Rails.application.routes.draw do
  devise_for :users, skip: :all

  namespace :api do
    get "csrf", to: "csrf#show"
    get "me", to: "sessions#show"
    post "session", to: "sessions#create"
    delete "session", to: "sessions#destroy"
    get "invitation", to: "invitations#show"
    put "invitation", to: "invitations#update"
    post "password", to: "passwords#create"
    put "password", to: "passwords#update"
    resources :accounts, only: [:index, :show, :create, :update, :destroy]
    resources :items, only: [:index, :show, :create, :update, :destroy]
    resources :item_requests, only: [:index, :show, :create] do
      member do
        post :dismiss
        post :confirm_withdrawal
      end
    end
    get "item_import_template", to: "item_imports#template"
    post "item_imports", to: "item_imports#create"
    resources :storage_locations, only: [:index, :show, :create, :update, :destroy]
    resources :departments, only: [:index, :show, :create, :update, :destroy]
    resources :purposes, only: [:index, :show, :create, :update, :destroy]
    resources :staff_members, only: [:index, :show, :create, :update, :destroy]
    resources :tax_rate_names, only: [:index, :update]
    resources :tax_rates, only: [:create, :update, :destroy]
    get "tax_quote", to: "tax_quotes#show"
    resources :movements, only: [:index, :show, :create, :destroy] do
      collection do
        get :history
        get :context
      end
    end
    get "stocks", to: "stocks#index"
    get "stock", to: "stocks#show"
    get "department_staff", to: "department_staff#show"
    patch "department_staff", to: "department_staff#update"
    patch "profile", to: "profile#update"
    get "push_subscription", to: "push_subscriptions#show"
    post "push_subscription", to: "push_subscriptions#create"
  end

  get "up" => "rails/health#show", as: :rails_health_check
end
