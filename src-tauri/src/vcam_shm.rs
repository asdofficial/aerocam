use std::ptr::null_mut;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Security::Authorization::{
    ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
};
use windows_sys::Win32::Security::{PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES};
use windows_sys::Win32::System::Memory::{
    CreateFileMappingW, MapViewOfFile, UnmapViewOfFile, FILE_MAP_ALL_ACCESS,
    MEMORY_MAPPED_VIEW_ADDRESS, PAGE_READWRITE,
};

pub const AEROCAM_SHM_MAGIC: u32 = 0x4145524F;
pub const AEROCAM_SHM_VERSION: u32 = 1;
pub const AEROCAM_MAX_WIDTH: usize = 3840;
pub const AEROCAM_MAX_HEIGHT: usize = 2160;
pub const AEROCAM_MAX_FRAME_BYTES: usize = AEROCAM_MAX_WIDTH * AEROCAM_MAX_HEIGHT * 2;

/// Naturally aligned 64-byte header matching `vcam-dll/shared_frame.h`.
#[repr(C)]
pub struct AerocamShmHeader {
    pub magic: u32,
    pub version: u32,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub active_slot: u32,
    pub frame_seq: AtomicU64,
    pub last_timestamp_ms: u64,
    pub is_streaming: AtomicU32,
    pub pad0: u32,
    pub reserved: [u8; 16],
}

#[repr(C)]
pub struct AerocamShmBuffer {
    pub header: AerocamShmHeader,
    pub slots: [[u8; AEROCAM_MAX_FRAME_BYTES]; 2],
}

struct ShmInner {
    h_map: HANDLE,
    ptr: *mut AerocamShmBuffer,
}

unsafe impl Send for ShmInner {}

fn create_owner_only_sd() -> PSECURITY_DESCRIPTOR {
    // Owner-only + SYSTEM full control DACL
    let mut sddl: Vec<u16> = "D:P(A;;GA;;;OW)(A;;GA;;;SY)".encode_utf16().collect();
    sddl.push(0);
    let mut sd: PSECURITY_DESCRIPTOR = null_mut();
    let ok = unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            SDDL_REVISION_1,
            &mut sd,
            null_mut(),
        )
    };
    if ok != 0 {
        sd
    } else {
        null_mut()
    }
}

pub struct VcamShm {
    inner: Mutex<Option<ShmInner>>,
}

impl Default for VcamShm {
    fn default() -> Self {
        Self::new()
    }
}

impl VcamShm {
    pub fn new() -> Self {
        let mut wide_name: Vec<u16> = "Local\\AerocamVirtualCam_v1".encode_utf16().collect();
        wide_name.push(0);

        let total_size = std::mem::size_of::<AerocamShmBuffer>();
        let size_high = ((total_size as u64) >> 32) as u32;
        let size_low = (total_size as u64 & 0xFFFF_FFFF) as u32;

        unsafe {
            let sd = create_owner_only_sd();
            let sa = SECURITY_ATTRIBUTES {
                nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: sd,
                bInheritHandle: 0,
            };
            let sa_ptr = if sd.is_null() {
                std::ptr::null()
            } else {
                &sa as *const SECURITY_ATTRIBUTES
            };

            let h_map = CreateFileMappingW(
                INVALID_HANDLE_VALUE,
                sa_ptr,
                PAGE_READWRITE,
                size_high,
                size_low,
                wide_name.as_ptr(),
            );
            if !sd.is_null() {
                LocalFree(sd);
            }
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
            (*ptr).header.frame_seq.store(0, Ordering::Release);
            (*ptr).header.is_streaming.store(0, Ordering::Release);

            Self {
                inner: Mutex::new(Some(ShmInner { h_map, ptr })),
            }
        }
    }

    pub fn set_streaming(&self, active: bool) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(ref shm) = *guard {
                unsafe {
                    (*shm.ptr)
                        .header
                        .is_streaming
                        .store(if active { 1 } else { 0 }, Ordering::Release);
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

                    // Convert RGBA -> YUY2 into the inactive slot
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

                            let y0 = (((66 * r0 + 129 * g0 + 25 * b0 + 128) >> 8) + 16)
                                .clamp(16, 235) as u8;
                            let y1 = (((66 * r1 + 129 * g1 + 25 * b1 + 128) >> 8) + 16)
                                .clamp(16, 235) as u8;

                            let r_avg = (r0 + r1) >> 1;
                            let g_avg = (g0 + g1) >> 1;
                            let b_avg = (b0 + b1) >> 1;

                            let u = (((-38 * r_avg - 74 * g_avg + 112 * b_avg + 128) >> 8) + 128)
                                .clamp(16, 240) as u8;
                            let v = (((112 * r_avg - 94 * g_avg - 18 * b_avg + 128) >> 8) + 128)
                                .clamp(16, 240) as u8;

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

                    // Seqlock write: odd while updating header, even when stable
                    let seq = hdr.frame_seq.load(Ordering::Relaxed);
                    hdr.frame_seq.store(seq.wrapping_add(1) | 1, Ordering::Release);
                    hdr.width = width;
                    hdr.height = height;
                    hdr.fps = fps;
                    hdr.active_slot = next_slot;
                    hdr.last_timestamp_ms = now_ms;
                    hdr.is_streaming.store(1, Ordering::Release);
                    hdr.frame_seq.store((seq.wrapping_add(2)) & !1, Ordering::Release);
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
                    (*shm.ptr).header.is_streaming.store(0, Ordering::Release);
                    let view = MEMORY_MAPPED_VIEW_ADDRESS {
                        Value: shm.ptr as *mut std::ffi::c_void,
                    };
                    UnmapViewOfFile(view);
                    CloseHandle(shm.h_map);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_is_64_bytes_and_aligned() {
        assert_eq!(std::mem::size_of::<AerocamShmHeader>(), 64);
        assert_eq!(std::mem::align_of::<AerocamShmHeader>(), 8);
        assert_eq!(std::mem::offset_of!(AerocamShmHeader, frame_seq), 24);
        assert_eq!(std::mem::offset_of!(AerocamShmHeader, last_timestamp_ms), 32);
        assert_eq!(std::mem::offset_of!(AerocamShmHeader, is_streaming), 40);
    }
}
