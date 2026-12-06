class Api::CompanyNamesController < ApplicationController
  before_action :require_active_user
  before_action :require_master_editor, except: [:index]

  def index
    records = relation.active.order(:name, :id)
    render json: {
      collection_name => records.map { |record| name_json(record) },
      active_count: records.size
    }
  end

  def show
    record = find_record
    render json: { record_name => name_json(record) } if record
  end

  def create
    record = relation.build(name: params[:name])
    if record.save
      render json: { record_name => name_json(record) }, status: :created
    else
      render_errors(record.errors.map(&:full_message))
    end
  end

  def update
    record = find_record
    return unless record

    record.name = params[:name]
    if record.save
      render json: { record_name => name_json(record) }
    else
      render_errors(record.errors.map(&:full_message))
    end
  end

  def destroy
    record = find_record
    return unless record

    record.update!(deleted_at: Time.current)
    head :no_content
  end

  private

  def find_record
    record = relation.active.find_by(id: params[:id])
    render_errors([missing_message], status: :not_found) if record.nil?
    record
  end

  def name_json(record)
    { id: record.id, name: record.name }
  end

  def relation
    current_user.company.public_send(collection_name)
  end

  def collection_name
    raise NotImplementedError
  end

  def record_name
    raise NotImplementedError
  end

  def missing_message
    raise NotImplementedError
  end
end
