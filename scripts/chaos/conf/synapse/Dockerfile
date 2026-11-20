# The Synapse of e2e/docker (pinned there) with the S3 storage provider of the media (element-hq/synapse-s3-storage-provider):
# the official image does not ship it. /data belongs to the user Synapse runs as (991), the volume takes it from here.
ARG SYNAPSE_BASE_IMAGE=ghcr.io/element-hq/synapse:v1.162.0
FROM ${SYNAPSE_BASE_IMAGE}
RUN pip install --no-cache-dir synapse-s3-storage-provider==1.7.0 \
 && mkdir -p /data/media_store \
 && chown -R 991:991 /data
