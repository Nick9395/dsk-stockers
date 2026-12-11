module DecimalText
  module_function

  def format(value)
    return nil if value.nil?

    text = value.is_a?(Integer) ? value.to_s : value.to_s("F")
    text.sub(/\.0+\z/, "").sub(/(\.\d*?)0+\z/, "\\1")
  end
end
