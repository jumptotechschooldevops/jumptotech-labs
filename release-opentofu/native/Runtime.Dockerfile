ARG ALPINE=opentofu-native:alpine
FROM ${ALPINE}
ARG PROFILE
ARG SOURCE_DATE_EPOCH
ENV HOME=/home/student LANG=C.UTF-8 LC_ALL=C.UTF-8 EDITOR=nano PAGER=less \
    TF_CLI_CONFIG_FILE=/etc/opentofu/cli.tofurc TF_IN_AUTOMATION=1 CHECKPOINT_DISABLE=1
RUN --mount=type=bind,source=apk,target=/apks set -eu; \
    apk verify /apks/*.apk; apk --repositories-file /dev/null --no-network --no-cache add /apks/*.apk; \
    addgroup -g 1001 student; adduser -D -u 1001 -G student -s /bin/bash student; \
    chmod 0755 /home/student; \
    apk_epoch="$(date -u -d "@${SOURCE_DATE_EPOCH:?}" '+%Y-%m-%d %H:%M:%S')"; \
    apk_header='^Running `apk --repositories-file /dev/null --no-network --no-cache add /apks/[^`]+` at '; \
    apk_time='[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$'; \
    test "$(grep -Ec "${apk_header}${apk_time}" /var/log/apk.log)" -eq 1; \
    sed -E -i "s|(${apk_header})${apk_time}|\1${apk_epoch} UTC (SOURCE_DATE_EPOCH)|" /var/log/apk.log; \
    grep -Fq " at ${apk_epoch} UTC (SOURCE_DATE_EPOCH)" /var/log/apk.log
COPY --chmod=0755 tofu /usr/local/bin/tofu
COPY --chmod=0644 cli.tofurc /etc/opentofu/cli.tofurc
COPY mirror/ /opt/terraform/mirror/
COPY licenses/ /usr/share/licenses/jtt-experimental/
COPY checks/ /opt/check/
RUN --network=none set -eu; ln -s tofu /usr/local/bin/terraform; \
    chmod 0755 /etc/opentofu; \
    chmod -R a+rX /opt/check /opt/terraform/mirror /usr/share/licenses/jtt-experimental; \
    test ! -f /usr/share/licenses/jtt-experimental/terraform.LICENSE; \
    tofu version | grep -Fx 'OpenTofu v1.13.14'
USER 1001:1001
WORKDIR /home/student
RUN --network=none set -eu; \
    test -r "$TF_CLI_CONFIG_FILE"; \
    (cd /opt/terraform/mirror; sha256sum -c /opt/check/providers.sha256); \
    work=$(mktemp -d); cd "$work"; cp /opt/check/check.tf.json .; \
    tofu init -backend=false -input=false; tofu providers schema -json >/dev/null; \
    cd /; rm -rf "$work"
LABEL io.jtt.iac.runtime="opentofu-1.13.14" io.jtt.iac.cli-build="jtt-security-2" io.jtt.iac.profile="${PROFILE}"
CMD ["sleep", "infinity"]
