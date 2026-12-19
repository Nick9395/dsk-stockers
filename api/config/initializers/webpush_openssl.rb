# OpenSSL 3 では、作った後の鍵へ秘密鍵を書き込めない。
# webpush 1.1.0 の生成と読み込みだけ、読み取り専用の鍵に差し替える。
module Webpush
  class VapidKey
    def initialize
      @curve = OpenSSL::PKey::EC.generate("prime256v1")
    end

    def self.from_keys(public_key, private_key)
      raw_private = Webpush.decode64(private_key)
      raw_public = Webpush.decode64(public_key)
      sequence = OpenSSL::ASN1::Sequence([
        OpenSSL::ASN1::Integer(1),
        OpenSSL::ASN1::OctetString(raw_private),
        OpenSSL::ASN1::ASN1Data.new([OpenSSL::ASN1::ObjectId("prime256v1")], 0, :CONTEXT_SPECIFIC),
        OpenSSL::ASN1::ASN1Data.new([OpenSSL::ASN1::BitString(raw_public)], 1, :CONTEXT_SPECIFIC)
      ])
      instance = allocate
      instance.instance_variable_set(:@curve, OpenSSL::PKey.read(sequence.to_der))
      instance
    end
  end

  module Encryption
    def encrypt(message, p256dh, auth)
      assert_arguments(message, p256dh, auth)

      group_name = "prime256v1"
      salt = Random.new.bytes(16)
      server = OpenSSL::PKey::EC.generate(group_name)
      server_public_key_bn = server.public_key.to_bn
      group = OpenSSL::PKey::EC::Group.new(group_name)
      client_public_key_bn = OpenSSL::BN.new(Webpush.decode64(p256dh), 2)
      client_public_key = OpenSSL::PKey::EC::Point.new(group, client_public_key_bn)
      shared_secret = server.dh_compute_key(client_public_key)
      client_auth_token = Webpush.decode64(auth)
      info = "WebPush: info\0" + client_public_key_bn.to_s(2) + server_public_key_bn.to_s(2)
      content_encryption_key_info = "Content-Encoding: aes128gcm\0"
      nonce_info = "Content-Encoding: nonce\0"
      prk = HKDF.new(shared_secret, salt: client_auth_token, algorithm: "SHA256", info: info).next_bytes(32)
      content_encryption_key = HKDF.new(prk, salt: salt, info: content_encryption_key_info).next_bytes(16)
      nonce = HKDF.new(prk, salt: salt, info: nonce_info).next_bytes(12)
      ciphertext = encrypt_payload(message, content_encryption_key, nonce)
      serverkey16bn = convert16bit(server_public_key_bn)
      record_size = ciphertext.bytesize
      raise ArgumentError, "encrypted payload is too big" if record_size > 4096

      "#{salt}" + [record_size].pack("N*") + [serverkey16bn.bytesize].pack("C*") + serverkey16bn + ciphertext
    end
  end
end
