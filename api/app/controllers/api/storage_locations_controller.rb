class Api::StorageLocationsController < ApplicationController
  before_action :require_active_user
  before_action :require_master_editor, except: [:index, :show]

  def index
    locations = current_user.company.storage_locations.active.order(:name, :id)
    render json: {
      storage_locations: locations.map { |location| location_json(location) },
      active_count: locations.size
    }
  end

  def show
    location = find_location
    render json: { storage_location: location_json(location) } if location
  end

  def create
    location = current_user.company.storage_locations.build(location_attributes)
    if location.save
      render json: { storage_location: location_json(location) }, status: :created
    else
      render_errors(location.errors.map(&:full_message))
    end
  rescue ActiveRecord::RecordNotUnique
    render_errors([StorageLocation.unique_error_message(nil)])
  end

  def update
    location = find_location
    return unless location

    location.assign_attributes(location_attributes)
    if location.save
      render json: { storage_location: location_json(location) }
    else
      render_errors(location.errors.map(&:full_message))
    end
  rescue ActiveRecord::RecordNotUnique
    render_errors([StorageLocation.unique_error_message(nil)])
  end

  def destroy
    location = find_location
    return unless location

    location.update!(deleted_at: Time.current)
    head :no_content
  end

  private

  def find_location
    location = current_user.company.storage_locations.active.find_by(id: params[:id])
    unless location
      render_errors(["保管場所が見つかりません"], status: :not_found)
      return nil
    end
    location
  end

  def location_attributes
    { name: params[:name] }
  end

  def location_json(location)
    { id: location.id, name: location.name }
  end
end
