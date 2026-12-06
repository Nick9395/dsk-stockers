module DecimalText
  module_function

  def format(value)
    return nil if value.nil?

    value.to_s("F").sub(/\.0+\z/, "").sub(/(\.\d*?)0+\z/, "\\1")
  end
end
