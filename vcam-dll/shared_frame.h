#pragma once
#include <stdint.h>

#define AEROCAM_SHM_NAME_LOCAL  L"Local\\AerocamVirtualCam_v1"
#define AEROCAM_SHM_NAME_GLOBAL L"Global\\AerocamVirtualCam_v1"
#define AEROCAM_SHM_MAGIC       0x4145524Fu /* 'AERO' */
#define AEROCAM_SHM_VERSION     1u

#define AEROCAM_MAX_WIDTH       3840u
#define AEROCAM_MAX_HEIGHT      2160u
#define AEROCAM_MAX_FRAME_BYTES (AEROCAM_MAX_WIDTH * AEROCAM_MAX_HEIGHT * 2u) /* YUY2: 2 bytes/pixel */

#pragma pack(push, 1)
typedef struct AerocamShmHeader {
    uint32_t magic;
    uint32_t version;
    uint32_t width;
    uint32_t height;
    uint32_t fps;
    uint32_t active_slot;      /* 0 or 1 */
    uint64_t frame_seq;        /* incremented each frame */
    uint64_t last_timestamp_ms;
    uint32_t is_streaming;     /* 0 = standby, 1 = live */
    uint8_t  reserved[20];     /* pad to 64 bytes */
} AerocamShmHeader;

typedef struct AerocamShmBuffer {
    AerocamShmHeader header;
    uint8_t slots[2][AEROCAM_MAX_FRAME_BYTES];
} AerocamShmBuffer;
#pragma pack(pop)
