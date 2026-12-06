require Rails.root.join("lib/middleware/origin_guard")

Rails.application.config.middleware.insert_before 0, OriginGuard
