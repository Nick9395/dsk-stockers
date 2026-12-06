module TextNormalizer
  # 前後の空白だけを除く。途中の空白は名前の違いとして残す。
  def self.strip_text(value)
    value.to_s.gsub(/\A[[:space:]]+|[[:space:]]+\z/, "").presence
  end
end
