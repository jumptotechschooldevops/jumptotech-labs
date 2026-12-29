# The build driver must resolve this to the locally verified TF-064 image
# for this profile. The final stage contains only the cleaned filesystem.
ARG VERIFIED_BASE=scratch
FROM ${VERIFIED_BASE} AS filesystem
USER root
COPY tofu /usr/local/bin/tofu
COPY opentofu.LICENSE /usr/share/licenses/jtt-experimental/opentofu.LICENSE
COPY cli.tofurc /etc/opentofu/cli.tofurc
RUN --network=none set -eu; \
    rm -f /usr/local/bin/terraform /usr/share/licenses/jtt-experimental/terraform.LICENSE; \
    chmod 0755 /usr/local/bin/tofu; \
    chmod 0644 /etc/opentofu/cli.tofurc /usr/share/licenses/jtt-experimental/opentofu.LICENSE; \
    ln -s tofu /usr/local/bin/terraform; \
    cd /opt/terraform/mirror; \
    cp -al registry.terraform.io registry.opentofu.org; \
    rm -f /etc/terraform/cli.tfrc; \
    test "$(readlink /usr/local/bin/terraform)" = tofu; \
    TF_CLI_CONFIG_FILE=/etc/opentofu/cli.tofurc tofu version | grep -Fx 'OpenTofu v1.13.14'

FROM scratch AS runtime
COPY --from=filesystem / /
ENV HOME=/home/student LANG=C.UTF-8 LC_ALL=C.UTF-8 EDITOR=nano PAGER=less \
    TF_CLI_CONFIG_FILE=/etc/opentofu/cli.tofurc TF_IN_AUTOMATION=1 CHECKPOINT_DISABLE=1
ARG PROFILE
ARG CLI_BUILD=upstream
LABEL io.jtt.iac.runtime="opentofu-1.13.14" io.jtt.iac.profile="${PROFILE}" \
      io.jtt.iac.cli-build="${CLI_BUILD}"
USER 1001:1001
WORKDIR /home/student
CMD ["sleep", "infinity"]
