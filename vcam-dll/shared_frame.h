#pragma once
#include <stdint.h>

#define AEROCAM_SHM_NAME_LOCAL  L"Local\\AerocamVirtualCam_v1"
#define AEROCAM_SHM_NAME_GLOBAL L"Global\\AerocamVirtualCam_v1"
#define AEROCAM_SHM_MAGIC       0x4145524Fu /* 'AERO' */
#define AEROCAM_SHM_VERSION     1u

#define AEROCAM_MAX_WIDTH       3840u
#define AEROCAM_MAX_HEIGHT      2160u
#define AEROCAM_MAX_FRAME_BYTES (AEROCAM_MAX_WIDTH * AEROCAM_MAX_HEIGHT * 2u) /* YUY2: 2 bytes/pixel */

/* Naturally aligned 64-byte header (no packed pragma) */
typedef struct AerocamShmHeader {
    uint32_t magic;             /* offset  0 */
    uint32_t version;           /* offset  4 */
    uint32_t width;             /* offset  8 */
    uint32_t height;            /* offset 12 */
    uint32_t fps;               /* offset 16 */
    uint32_t active_slot;       /* offset 20 (0 or 1) */
    uint64_t frame_seq;         /* offset 24 (seqlock: odd=writing, even=stable) */
    uint64_t last_timestamp_ms; /* offset 32 */
    uint32_t is_streaming;      /* offset 40 (0=standby, 1=live) */
    uint32_t pad0;              /* offset 44 */
    uint8_t  reserved[16];      /* offset 48..63 */
} AerocamShmHeader;

#ifdef __cplusplus
static_assert(sizeof(AerocamShmHeader) == 64, "AerocamShmHeader must be 64 bytes");
#endif

typedef struct AerocamShmBuffer {
    AerocamShmHeader header;
    uint8_t slots[2][AEROCAM_MAX_FRAME_BYTES];
} AerocamShmBuffer;
