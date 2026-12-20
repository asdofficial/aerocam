use std::ptr::null_mut;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Memory::{
    CreateFileMappingW, MapViewOfFile, UnmapViewOfFile, FILE_MAP_ALL_ACCESS, PAGE_READWRITE,
};

pub const AEROCAM_SHM_MAGIC: u32 = 0x4145524F;
pub const AEROCAM_SHM_VERSION: u32 = 1;
pub const AEROCAM_MAX_WIDTH: usize = 3840;
pub const AEROCAM_MAX_HEIGHT: usize = 2160;
pub const AEROCAM_MAX_FRAME_BYTES: usize = AEROCAM_MAX_WIDTH * AEROCAM_MAX_HEIGHT * 2;

#[repr(C, packed)]
pub struct AerocamShmHeader {
    pub magic: u32,
    pub version: u32,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub active_slot: u32,
    pub frame_seq: u64,
    pub last_timestamp_ms: u64,
    pub is_streaming: u32,
    pub reserved: [u8; 20],
}

#[repr(C, packed)]
pub struct AerocamShmBuffer {
    pub header: AerocamShmHeader,
    pub slots: [[u8; AEROCAM_MAX_FRAME_BYTES]; 2],
}

struct ShmInner {
    h_map: HANDLE,
    ptr: *mut AerocamShmBuffer,
}

unsafe impl Send for ShmInner {}

pub struct VcamShm {
    inner: Mutex<Option<ShmInner>>,
}

impl VcamShm {
    pub fn new() -> Self {
        let mut wide_name: Vec<u16> = "Local\\AerocamVirtualCam_v1".encode_utf16().collect();
        wide_name.push(0);

        let total_size = std::mem::size_of::<AerocamShmBuffer>();
        let size_high = ((total_size as u64) >> 32) as u32;
        let size_low = (total_size as u64 & 0xFFFF_FFFF) as u32;

        unsafe {
            let h_map = CreateFileMappingW(
                INVALID_HANDLE_VALUE,
                null_mut(),
                PAGE_READWRITE,
                size_high,
                size_low,
                wide_name.as_ptr(),
            );
            if h_map.is_null() {
                return Self {
                    inner: Mutex::new(None),
                };
            }
            let view = MapViewOfFile(h_map, FILE_MAP_ALL_ACCESS, 0, 0, total_size);
            if view.Value.is_null() {
                CloseHandle(h_map);
                return Self {
                    inner: Mutex::new(None),
                };
            }
            let ptr = view.Value as *mut AerocamShmBuffer;
            (*ptr).header.magic = AEROCAM_SHM_MAGIC;
            (*ptr).header.version = AEROCAM_SHM_VERSION;
            (*ptr).header.width = 1920;
            (*ptr).header.height = 1080;
            (*ptr).header.fps = 60;
            (*ptr).header.active_slot = 0;
            (*ptr).header.frame_seq = 0;
            (*ptr).header.is_streaming = 0;

            Self {
                inner: Mutex::new(Some(ShmInner { h_map, ptr })),
            }
        }
    }

    pub fn set_streaming(&self, active: bool) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(ref shm) = *guard {
                unsafe {
                    (*shm.ptr).header.is_streaming = if active { 1 } else { 0 };
                }
            }
        }
    }

    pub fn write_rgba_frame(&self, width: u32, height: u32, fps: u32, rgba: &[u8]) {
        let w = width as usize;
        let h = height as usize;
        if w == 0 || h == 0 || w > AEROCAM_MAX_WIDTH || h > AEROCAM_MAX_HEIGHT || (w & 1) != 0 {
            return;
        }
        if rgba.len() < w * h * 4 {
            return;
        }

        if let Ok(guard) = self.inner.lock() {
            if let Some(ref shm) = *guard {
                unsafe {
                    let hdr = &mut (*shm.ptr).header;
                    let next_slot = (hdr.active_slot ^ 1) & 1;
                    let dst = (*shm.ptr).slots[next_slot as usize].as_mut_ptr();

                    // Fast integer BT.601 RGBA -> YUY2 conversion
                    for y in 0..h {
                        let srow = rgba.as_ptr().add(y * w * 4);
                        let drow = dst.add(y * w * 2);
                        let mut x = 0usize;
                        while x < w {
                            let p0 = srow.add(x * 4);
                            let r0 = *p0 as i32;
                            let g0 = *p0.add(1) as i32;
                            let b0 = *p0.add(2) as i32;

                            let r1 = *p0.add(4) as i32;
                            let g1 = *p0.add(5) as i32;
                            let b1 = *p0.add(6) as i32;

                            let y0 = (((66 * r0 + 129 * g0 + 25 * b0 + 128) >> 8) + 16).clamp(16, 235) as u8;
                            let y1 = (((66 * r1 + 129 * g1 + 25 * b1 + 128) >> 8) + 16).clamp(16, 235) as u8;

                            let r_avg = (r0 + r1) >> 1;
                            let g_avg = (g0 + g1) >> 1;
                            let b_avg = (b0 + b1) >> 1;

                            let u = (((-38 * r_avg - 74 * g_avg + 112 * b_avg + 128) >> 8) + 128).clamp(16, 240) as u8;
                            let v = (((112 * r_avg - 94 * g_avg - 18 * b_avg + 128) >> 8) + 128).clamp(16, 240) as u8;

                            let d = drow.add(x * 2);
                            *d = y0;
                            *d.add(1) = u;
                            *d.add(2) = y1;
                            *d.add(3) = v;

                            x += 2;
                        }
                    }

                    let now_ms = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);

                    hdr.width = width;
                    hdr.height = height;
                    hdr.fps = fps;
                    hdr.active_slot = next_slot;
                    hdr.frame_seq = hdr.frame_seq.wrapping_add(1);
                    hdr.last_timestamp_ms = now_ms;
                    hdr.is_streaming = 1;
                }
            }
        }
    }
}

impl Drop for VcamShm {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(shm) = guard.take() {
                unsafe {
                    (*shm.ptr).header.is_streaming = 0;
                    let view = windows_sys::Win32::System::Memory::MEMORY_MAPPED_VIEW_ADDRESS {
                        Value: shm.ptr as *mut std::ffi::c_void,
                    };
                    UnmapViewOfFile(view);
                    CloseHandle(shm.h_map);
                }
            }
        }
    }
}
