# Extract the content identity from a one-platform Docker image archive.
base_config_sha256() {
    local file=$1 config
    config=$(tar -xOf "$file" manifest.json |
        jq -er 'select(type=="array" and length==1) | .[0].Config |
            select(test("^(blobs/sha256/[a-f0-9]{64}|[a-f0-9]{64}[.]json)$"))')
    tar -xOf "$file" "$config" | sha256sum | awk '{print $1}'
}
