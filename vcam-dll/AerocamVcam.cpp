#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <mmsystem.h>
#include <dshow.h>
#include <dvdmedia.h>
#include <olectl.h>
#include <initguid.h>
#include <stdint.h>
#include <string.h>
#include <stdio.h>
#include "shared_frame.h"

// {9B4F2C8E-6A12-4F81-9E3A-7C5D1B2A4E01}
DEFINE_GUID(CLSID_AerocamVirtualCam,
    0x9b4f2c8e, 0x6a12, 0x4f81, 0x9e, 0x3a, 0x7c, 0x5d, 0x1b, 0x2a, 0x4e, 0x01);

#ifndef AMPROPSETID_Pin
DEFINE_GUID(AMPROPSETID_Pin,
    0x9b00f101, 0x1567, 0x11d1, 0xb3, 0xf1, 0x00, 0xaa, 0x00, 0x37, 0x61, 0xc5);
#endif

#ifndef PIN_CATEGORY_CAPTURE
DEFINE_GUID(PIN_CATEGORY_CAPTURE,
    0xfb6c4281, 0x0353, 0x11d1, 0x90, 0x5f, 0x00, 0x00, 0xc0, 0xcc, 0x16, 0xba);
#endif

static HMODULE g_hModule = nullptr;
static LONG g_cDllRef = 0;

struct VideoCap {
    int width;
    int height;
    int fps;
};

static const VideoCap g_Caps[] = {
    { 1920, 1080, 60 },
    { 1920, 1080, 30 },
    { 1920, 1080, 24 },
    { 1280,  720, 60 },
    { 1280,  720, 30 },
    { 1280,  720, 24 },
    { 3840, 2160, 30 },
    { 3840, 2160, 24 },
};
static const int g_NumCaps = sizeof(g_Caps) / sizeof(g_Caps[0]);

static HRESULT InitMediaTypeYUY2(AM_MEDIA_TYPE* pmt, int w, int h, int fps) {
    if (!pmt) return E_POINTER;
    ZeroMemory(pmt, sizeof(AM_MEDIA_TYPE));
    VIDEOINFOHEADER* vih = (VIDEOINFOHEADER*)CoTaskMemAlloc(sizeof(VIDEOINFOHEADER));
    if (!vih) return E_OUTOFMEMORY;
    ZeroMemory(vih, sizeof(VIDEOINFOHEADER));

    vih->AvgTimePerFrame = 10000000LL / (fps > 0 ? fps : 30);
    vih->dwBitRate = (DWORD)w * (DWORD)h * 16u * (DWORD)fps;
    vih->bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    vih->bmiHeader.biWidth = w;
    vih->bmiHeader.biHeight = h;
    vih->bmiHeader.biPlanes = 1;
    vih->bmiHeader.biBitCount = 16;
    vih->bmiHeader.biCompression = MAKEFOURCC('Y', 'U', 'Y', '2');
    vih->bmiHeader.biSizeImage = (DWORD)w * (DWORD)h * 2u;

    pmt->majortype = MEDIATYPE_Video;
    pmt->subtype = MEDIASUBTYPE_YUY2;
    pmt->bFixedSizeSamples = TRUE;
    pmt->bTemporalCompression = FALSE;
    pmt->lSampleSize = vih->bmiHeader.biSizeImage;
    pmt->formattype = FORMAT_VideoInfo;
    pmt->cbFormat = sizeof(VIDEOINFOHEADER);
    pmt->pbFormat = (BYTE*)vih;
    return S_OK;
}

static void FreeMediaTypeData(AM_MEDIA_TYPE* pmt) {
    if (!pmt) return;
    if (pmt->cbFormat != 0 && pmt->pbFormat) {
        CoTaskMemFree(pmt->pbFormat);
        pmt->pbFormat = nullptr;
        pmt->cbFormat = 0;
    }
    if (pmt->pUnk) {
        pmt->pUnk->Release();
        pmt->pUnk = nullptr;
    }
}

static HRESULT CopyMediaTypeData(AM_MEDIA_TYPE* dst, const AM_MEDIA_TYPE* src) {
    if (!dst || !src) return E_POINTER;
    *dst = *src;
    if (src->cbFormat && src->pbFormat) {
        dst->pbFormat = (BYTE*)CoTaskMemAlloc(src->cbFormat);
        if (!dst->pbFormat) return E_OUTOFMEMORY;
        memcpy(dst->pbFormat, src->pbFormat, src->cbFormat);
    } else {
        dst->pbFormat = nullptr;
        dst->cbFormat = 0;
    }
    if (dst->pUnk) dst->pUnk->AddRef();
    return S_OK;
}

class AerocamFilter;

class AerocamEnumMediaTypes : public IEnumMediaTypes {
    LONG m_ref = 1;
    ULONG m_idx = 0;
public:
    AerocamEnumMediaTypes(ULONG idx = 0) : m_idx(idx) { InterlockedIncrement(&g_cDllRef); }
    ~AerocamEnumMediaTypes() { InterlockedDecrement(&g_cDllRef); }

    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IEnumMediaTypes) {
            *ppv = static_cast<IEnumMediaTypes*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&m_ref); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&m_ref);
        if (r == 0) delete this;
        return r;
    }

    HRESULT STDMETHODCALLTYPE Next(ULONG cMediaTypes, AM_MEDIA_TYPE** ppMediaTypes, ULONG* pcFetched) override {
        if (!ppMediaTypes) return E_POINTER;
        ULONG fetched = 0;
        while (fetched < cMediaTypes && m_idx < (ULONG)g_NumCaps) {
            AM_MEDIA_TYPE* pmt = (AM_MEDIA_TYPE*)CoTaskMemAlloc(sizeof(AM_MEDIA_TYPE));
            if (!pmt) return E_OUTOFMEMORY;
            InitMediaTypeYUY2(pmt, g_Caps[m_idx].width, g_Caps[m_idx].height, g_Caps[m_idx].fps);
            ppMediaTypes[fetched++] = pmt;
            m_idx++;
        }
        if (pcFetched) *pcFetched = fetched;
        return (fetched == cMediaTypes) ? S_OK : S_FALSE;
    }
    HRESULT STDMETHODCALLTYPE Skip(ULONG cMediaTypes) override {
        m_idx += cMediaTypes;
        return (m_idx <= (ULONG)g_NumCaps) ? S_OK : S_FALSE;
    }
    HRESULT STDMETHODCALLTYPE Reset() override { m_idx = 0; return S_OK; }
    HRESULT STDMETHODCALLTYPE Clone(IEnumMediaTypes** ppEnum) override {
        if (!ppEnum) return E_POINTER;
        *ppEnum = new AerocamEnumMediaTypes(m_idx);
        return S_OK;
    }
};

class AerocamPin : public IPin, public IAMStreamConfig, public IKsPropertySet, public IQualityControl {
    LONG m_ref = 1;
    AerocamFilter* m_filter = nullptr;
    IPin* m_connected = nullptr;
    IMemInputPin* m_inputPin = nullptr;
    IMemAllocator* m_allocator = nullptr;
    AM_MEDIA_TYPE m_mt{};
    int m_width = 1920;
    int m_height = 1080;
    int m_fps = 60;
    CRITICAL_SECTION m_cs;

    HANDLE m_hThread = nullptr;
    volatile LONG m_running = 0;

    HANDLE m_hMap = nullptr;
    AerocamShmBuffer* m_shm = nullptr;
    uint32_t m_standbyTick = 0;

    void OpenShmIfNeeded() {
        if (m_shm) return;
        m_hMap = OpenFileMappingW(FILE_MAP_READ, FALSE, AEROCAM_SHM_NAME_LOCAL);
        if (!m_hMap) {
            m_hMap = OpenFileMappingW(FILE_MAP_READ, FALSE, AEROCAM_SHM_NAME_GLOBAL);
        }
        if (m_hMap) {
            m_shm = (AerocamShmBuffer*)MapViewOfFile(m_hMap, FILE_MAP_READ, 0, 0, sizeof(AerocamShmBuffer));
            if (!m_shm) {
                CloseHandle(m_hMap);
                m_hMap = nullptr;
            }
        }
    }

    void CloseShm() {
        if (m_shm) { UnmapViewOfFile(m_shm); m_shm = nullptr; }
        if (m_hMap) { CloseHandle(m_hMap); m_hMap = nullptr; }
    }

    void FillStandbyFrame(uint8_t* dst, int w, int h) {
        // Dark studio slate YUY2: Y=18, U=128, V=128 with subtle animated pulse bar at bottom
        m_standbyTick++;
        int barW = w / 4;
        int barX = (int)((m_standbyTick * 6) % (w + barW)) - barW;
        for (int y = 0; y < h; y++) {
            uint8_t* row = dst + (size_t)y * (size_t)w * 2u;
            bool isBarRow = (y >= h - 6 && y < h - 2);
            for (int x = 0; x < w; x += 2) {
                uint8_t Y0 = 16, Y1 = 16, U = 128, V = 128;
                if (isBarRow && x >= barX && x < barX + barW) {
                    Y0 = 165; Y1 = 165; U = 86; V = 166; // subtle amber pulse
                }
                row[x * 2 + 0] = Y0;
                row[x * 2 + 1] = U;
                row[x * 2 + 2] = Y1;
                row[x * 2 + 3] = V;
            }
        }
    }

    static bool IsValidDims(int w, int h) {
        return w > 0 && h > 0 && (w & 1) == 0 &&
               w <= (int)AEROCAM_MAX_WIDTH && h <= (int)AEROCAM_MAX_HEIGHT;
    }

    static void CopyScaleYUY2(const uint8_t* src, int sw, int sh, uint8_t* dst, int dw, int dh) {
        if (sw == dw && sh == dh) {
            memcpy(dst, src, (size_t)dw * (size_t)dh * 2u);
            return;
        }
        // Fixed-point 16.16 scaling (no per-pixel integer division)
        const uint32_t xStep = ((uint32_t)sw << 16) / (uint32_t)dw;
        const uint32_t yStep = ((uint32_t)sh << 16) / (uint32_t)dh;
        uint32_t syFp = 0;
        for (int y = 0; y < dh; y++) {
            const int sy = (int)(syFp >> 16);
            syFp += yStep;
            const uint8_t* srow = src + (size_t)sy * (size_t)sw * 2u;
            uint8_t* drow = dst + (size_t)y * (size_t)dw * 2u;
            uint32_t sxFp = 0;
            for (int x = 0; x < dw; x += 2) {
                const int sx = (int)(sxFp >> 16) & ~1;
                sxFp += xStep * 2u;
                drow[x * 2 + 0] = srow[sx * 2 + 0];
                drow[x * 2 + 1] = srow[sx * 2 + 1];
                drow[x * 2 + 2] = srow[sx * 2 + 2];
                drow[x * 2 + 3] = srow[sx * 2 + 3];
            }
        }
    }

    static uint64_t GetUnixEpochMs() {
        FILETIME ft{};
        GetSystemTimeAsFileTime(&ft);
        ULARGE_INTEGER ui{};
        ui.LowPart = ft.dwLowDateTime;
        ui.HighPart = ft.dwHighDateTime;
        constexpr uint64_t EPOCH_DIFF = 116444736000000000ULL;
        if (ui.QuadPart < EPOCH_DIFF) return 0;
        return (ui.QuadPart - EPOCH_DIFF) / 10000ULL;
    }

    static bool IsTimestampFresh(uint64_t tsMs, uint64_t nowMs) {
        if (tsMs == 0 || nowMs == 0) return false;
        if (tsMs > nowMs + 5000ULL) return false; // reject invalid future skew
        if (nowMs > tsMs && (nowMs - tsMs) > 2000ULL) return false; // stale (>2s)
        return true;
    }

    bool ReadFrameSeqlock(uint8_t* dst, int dw, int dh) {
        OpenShmIfNeeded();
        if (!m_shm) return false;
        const AerocamShmHeader* hdr = &m_shm->header;
        const uint64_t nowMs = GetUnixEpochMs();

        for (int attempt = 0; attempt < 3; attempt++) {
            uint64_t seq1 = __atomic_load_n(&hdr->frame_seq, __ATOMIC_ACQUIRE);
            if ((seq1 & 1u) != 0) {
                continue;
            }
            uint32_t magic = __atomic_load_n(&hdr->magic, __ATOMIC_RELAXED);
            uint32_t version = __atomic_load_n(&hdr->version, __ATOMIC_RELAXED);
            uint32_t streaming = __atomic_load_n(&hdr->is_streaming, __ATOMIC_RELAXED);
            uint32_t slot = __atomic_load_n(&hdr->active_slot, __ATOMIC_RELAXED) & 1u;
            int sw = (int)__atomic_load_n(&hdr->width, __ATOMIC_RELAXED);
            int sh = (int)__atomic_load_n(&hdr->height, __ATOMIC_RELAXED);
            uint64_t tsMs = __atomic_load_n(&hdr->last_timestamp_ms, __ATOMIC_RELAXED);

            if (magic != AEROCAM_SHM_MAGIC || version != AEROCAM_SHM_VERSION || streaming != 1u) {
                return false;
            }
            if (!IsTimestampFresh(tsMs, nowMs)) {
                return false;
            }
            if (!IsValidDims(sw, sh)) {
                return false;
            }

            CopyScaleYUY2(m_shm->slots[slot], sw, sh, dst, dw, dh);

            uint64_t seq2 = __atomic_load_n(&hdr->frame_seq, __ATOMIC_ACQUIRE);
            if (seq1 == seq2) {
                return true;
            }
        }
        return false;
    }

    static DWORD WINAPI PushThreadProc(LPVOID param) {
        AerocamPin* self = (AerocamPin*)param;
        CoInitializeEx(nullptr, COINIT_MULTITHREADED);
        timeBeginPeriod(1);

        LARGE_INTEGER freq{}, nextTick{};
        QueryPerformanceFrequency(&freq);
        QueryPerformanceCounter(&nextTick);

        REFERENCE_TIME rtStart = 0;

        while (InterlockedCompareExchange(&self->m_running, 0, 0) == 1) {
            IMemInputPin* inputPin = nullptr;
            IMemAllocator* allocator = nullptr;
            int w = 0, h = 0, fps = 30;

            EnterCriticalSection(&self->m_cs);
            inputPin = self->m_inputPin;
            allocator = self->m_allocator;
            w = self->m_width;
            h = self->m_height;
            fps = self->m_fps > 0 ? self->m_fps : 30;
            if (inputPin) inputPin->AddRef();
            if (allocator) allocator->AddRef();
            LeaveCriticalSection(&self->m_cs);

            if (!inputPin || !allocator || !IsValidDims(w, h)) {
                if (inputPin) inputPin->Release();
                if (allocator) allocator->Release();
                Sleep(10);
                QueryPerformanceCounter(&nextTick);
                continue;
            }

            REFERENCE_TIME frameDuration = 10000000LL / fps;
            LONGLONG stepTicks = freq.QuadPart / fps;

            IMediaSample* sample = nullptr;
            HRESULT hr = allocator->GetBuffer(&sample, nullptr, nullptr, 0);
            if (FAILED(hr) || !sample) {
                inputPin->Release();
                allocator->Release();
                Sleep(2);
                continue;
            }

            BYTE* pBuf = nullptr;
            sample->GetPointer(&pBuf);
            long bufSize = sample->GetSize();
            size_t neededSz = (size_t)w * (size_t)h * 2u;
            long needed = (long)neededSz;

            if (pBuf && neededSz <= (size_t)AEROCAM_MAX_FRAME_BYTES && bufSize >= needed) {
                bool live = self->ReadFrameSeqlock(pBuf, w, h);
                if (!live) {
                    self->FillStandbyFrame(pBuf, w, h);
                }
                sample->SetActualDataLength(needed);
                REFERENCE_TIME rtEnd = rtStart + frameDuration;
                sample->SetTime(&rtStart, &rtEnd);
                sample->SetSyncPoint(TRUE);
                rtStart = rtEnd;

                inputPin->Receive(sample);
            }
            sample->Release();
            inputPin->Release();
            allocator->Release();

            nextTick.QuadPart += stepTicks;
            LARGE_INTEGER now{};
            QueryPerformanceCounter(&now);
            LONGLONG remMs = ((nextTick.QuadPart - now.QuadPart) * 1000LL) / freq.QuadPart;
            if (remMs > 1) {
                Sleep((DWORD)(remMs - 1));
            } else if (remMs < -50) {
                nextTick = now;
            }
        }

        timeEndPeriod(1);
        self->CloseShm();
        CoUninitialize();
        return 0;
    }

public:
    AerocamPin(AerocamFilter* filter) : m_filter(filter) {
        InitializeCriticalSection(&m_cs);
        InitMediaTypeYUY2(&m_mt, m_width, m_height, m_fps);
        InterlockedIncrement(&g_cDllRef);
    }
    ~AerocamPin() {
        StopStreaming();
        FreeMediaTypeData(&m_mt);
        DeleteCriticalSection(&m_cs);
        InterlockedDecrement(&g_cDllRef);
    }

    void StartStreaming() {
        if (InterlockedCompareExchange(&m_running, 1, 0) == 0) {
            m_hThread = CreateThread(nullptr, 0, PushThreadProc, this, 0, nullptr);
        }
    }

    void StopStreaming() {
        if (InterlockedCompareExchange(&m_running, 0, 1) == 1) {
            if (m_hThread) {
                WaitForSingleObject(m_hThread, 2000);
                CloseHandle(m_hThread);
                m_hThread = nullptr;
            }
        }
    }

    // IUnknown
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IPin) { *ppv = static_cast<IPin*>(this); }
        else if (riid == IID_IAMStreamConfig) { *ppv = static_cast<IAMStreamConfig*>(this); }
        else if (riid == IID_IKsPropertySet) { *ppv = static_cast<IKsPropertySet*>(this); }
        else if (riid == IID_IQualityControl) { *ppv = static_cast<IQualityControl*>(this); }
        else { *ppv = nullptr; return E_NOINTERFACE; }
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&m_ref); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&m_ref);
        if (r == 0) delete this;
        return r;
    }

    // IPin
    HRESULT STDMETHODCALLTYPE Connect(IPin* pReceivePin, const AM_MEDIA_TYPE* pmt) override {
        if (!pReceivePin) return E_POINTER;
        EnterCriticalSection(&m_cs);
        if (m_connected) { LeaveCriticalSection(&m_cs); return VFW_E_ALREADY_CONNECTED; }

        AM_MEDIA_TYPE useMt{};
        if (pmt && pmt->majortype == MEDIATYPE_Video && pmt->subtype == MEDIASUBTYPE_YUY2 &&
            pmt->formattype == FORMAT_VideoInfo && pmt->pbFormat && pmt->cbFormat >= sizeof(VIDEOINFOHEADER)) {
            VIDEOINFOHEADER* checkVih = (VIDEOINFOHEADER*)pmt->pbFormat;
            if (!IsValidDims(checkVih->bmiHeader.biWidth, abs(checkVih->bmiHeader.biHeight))) {
                LeaveCriticalSection(&m_cs);
                return VFW_E_INVALIDMEDIATYPE;
            }
            CopyMediaTypeData(&useMt, pmt);
        } else {
            CopyMediaTypeData(&useMt, &m_mt);
        }

        HRESULT hr = pReceivePin->ReceiveConnection(this, &useMt);
        if (FAILED(hr)) {
            FreeMediaTypeData(&useMt);
            LeaveCriticalSection(&m_cs);
            return hr;
        }

        IMemInputPin* inputPin = nullptr;
        hr = pReceivePin->QueryInterface(IID_IMemInputPin, (void**)&inputPin);
        if (FAILED(hr) || !inputPin) {
            FreeMediaTypeData(&useMt);
            pReceivePin->Disconnect();
            LeaveCriticalSection(&m_cs);
            return E_FAIL;
        }

        IMemAllocator* alloc = nullptr;
        hr = inputPin->GetAllocator(&alloc);
        if (FAILED(hr) || !alloc) {
            hr = CoCreateInstance(CLSID_MemoryAllocator, nullptr, CLSCTX_INPROC_SERVER, IID_IMemAllocator, (void**)&alloc);
        }
        if (SUCCEEDED(hr) && alloc) {
            VIDEOINFOHEADER* vih = (VIDEOINFOHEADER*)useMt.pbFormat;
            ALLOCATOR_PROPERTIES req{}, actual{};
            req.cBuffers = 2;
            req.cbBuffer = (long)vih->bmiHeader.biSizeImage;
            req.cbAlign = 1;
            req.cbPrefix = 0;
            alloc->SetProperties(&req, &actual);
            inputPin->NotifyAllocator(alloc, FALSE);
            alloc->Commit();
        }

        FreeMediaTypeData(&m_mt);
        m_mt = useMt;
        VIDEOINFOHEADER* vih = (VIDEOINFOHEADER*)m_mt.pbFormat;
        m_width = vih->bmiHeader.biWidth;
        m_height = abs(vih->bmiHeader.biHeight);
        m_fps = vih->AvgTimePerFrame > 0 ? (int)(10000000LL / vih->AvgTimePerFrame) : 30;

        m_connected = pReceivePin;
        m_connected->AddRef();
        m_inputPin = inputPin;
        m_allocator = alloc;
        LeaveCriticalSection(&m_cs);
        return S_OK;
    }

    HRESULT STDMETHODCALLTYPE ReceiveConnection(IPin*, const AM_MEDIA_TYPE*) override { return E_UNEXPECTED; }
    HRESULT STDMETHODCALLTYPE Disconnect() override {
        IMemAllocator* allocToDecommit = nullptr;
        EnterCriticalSection(&m_cs);
        allocToDecommit = m_allocator;
        if (allocToDecommit) allocToDecommit->AddRef();
        LeaveCriticalSection(&m_cs);

        // Stop thread and decommit outside m_cs to avoid deadlock with PushThreadProc
        if (allocToDecommit) {
            allocToDecommit->Decommit();
            allocToDecommit->Release();
        }
        StopStreaming();

        EnterCriticalSection(&m_cs);
        if (m_allocator) { m_allocator->Release(); m_allocator = nullptr; }
        if (m_inputPin) { m_inputPin->Release(); m_inputPin = nullptr; }
        if (m_connected) { m_connected->Release(); m_connected = nullptr; }
        LeaveCriticalSection(&m_cs);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE ConnectedTo(IPin** pPin) override {
        if (!pPin) return E_POINTER;
        *pPin = m_connected;
        if (m_connected) { m_connected->AddRef(); return S_OK; }
        return VFW_E_NOT_CONNECTED;
    }
    HRESULT STDMETHODCALLTYPE ConnectionMediaType(AM_MEDIA_TYPE* pmt) override {
        if (!pmt) return E_POINTER;
        if (!m_connected) return VFW_E_NOT_CONNECTED;
        return CopyMediaTypeData(pmt, &m_mt);
    }
    HRESULT STDMETHODCALLTYPE QueryPinInfo(PIN_INFO* pInfo) override {
        if (!pInfo) return E_POINTER;
        pInfo->pFilter = reinterpret_cast<IBaseFilter*>(m_filter);
        if (pInfo->pFilter) pInfo->pFilter->AddRef();
        pInfo->dir = PINDIR_OUTPUT;
        wcscpy_s(pInfo->achName, L"Capture");
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE QueryDirection(PIN_DIRECTION* pPinDir) override {
        if (!pPinDir) return E_POINTER;
        *pPinDir = PINDIR_OUTPUT;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE QueryId(LPWSTR* Id) override {
        if (!Id) return E_POINTER;
        *Id = (LPWSTR)CoTaskMemAlloc(sizeof(L"Capture"));
        if (!*Id) return E_OUTOFMEMORY;
        wcscpy_s(*Id, 8, L"Capture");
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE QueryAccept(const AM_MEDIA_TYPE* pmt) override {
        if (!pmt) return E_POINTER;
        if (pmt->majortype == MEDIATYPE_Video && pmt->subtype == MEDIASUBTYPE_YUY2) {
            if (pmt->formattype == FORMAT_VideoInfo && pmt->pbFormat && pmt->cbFormat >= sizeof(VIDEOINFOHEADER)) {
                VIDEOINFOHEADER* vih = (VIDEOINFOHEADER*)pmt->pbFormat;
                if (!IsValidDims(vih->bmiHeader.biWidth, abs(vih->bmiHeader.biHeight))) {
                    return S_FALSE;
                }
            }
            return S_OK;
        }
        return S_FALSE;
    }
    HRESULT STDMETHODCALLTYPE EnumMediaTypes(IEnumMediaTypes** ppEnum) override {
        if (!ppEnum) return E_POINTER;
        *ppEnum = new AerocamEnumMediaTypes(0);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE QueryInternalConnections(IPin**, ULONG*) override { return E_NOTIMPL; }
    HRESULT STDMETHODCALLTYPE EndOfStream() override { return S_OK; }
    HRESULT STDMETHODCALLTYPE BeginFlush() override { return S_OK; }
    HRESULT STDMETHODCALLTYPE EndFlush() override { return S_OK; }
    HRESULT STDMETHODCALLTYPE NewSegment(REFERENCE_TIME, REFERENCE_TIME, double) override { return S_OK; }

    // IAMStreamConfig
    HRESULT STDMETHODCALLTYPE SetFormat(AM_MEDIA_TYPE* pmt) override {
        if (!pmt) return E_POINTER;
        if (pmt->majortype != MEDIATYPE_Video || pmt->subtype != MEDIASUBTYPE_YUY2) return VFW_E_INVALIDMEDIATYPE;
        if (pmt->formattype != FORMAT_VideoInfo || !pmt->pbFormat || pmt->cbFormat < sizeof(VIDEOINFOHEADER)) {
            return VFW_E_INVALIDMEDIATYPE;
        }
        VIDEOINFOHEADER* checkVih = (VIDEOINFOHEADER*)pmt->pbFormat;
        int newW = checkVih->bmiHeader.biWidth;
        int newH = abs(checkVih->bmiHeader.biHeight);
        if (!IsValidDims(newW, newH)) {
            return VFW_E_INVALIDMEDIATYPE;
        }
        EnterCriticalSection(&m_cs);
        FreeMediaTypeData(&m_mt);
        CopyMediaTypeData(&m_mt, pmt);
        m_width = newW;
        m_height = newH;
        m_fps = checkVih->AvgTimePerFrame > 0 ? (int)(10000000LL / checkVih->AvgTimePerFrame) : 30;
        LeaveCriticalSection(&m_cs);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetFormat(AM_MEDIA_TYPE** ppmt) override {
        if (!ppmt) return E_POINTER;
        *ppmt = (AM_MEDIA_TYPE*)CoTaskMemAlloc(sizeof(AM_MEDIA_TYPE));
        if (!*ppmt) return E_OUTOFMEMORY;
        return CopyMediaTypeData(*ppmt, &m_mt);
    }
    HRESULT STDMETHODCALLTYPE GetNumberOfCapabilities(int* piCount, int* piSize) override {
        if (!piCount || !piSize) return E_POINTER;
        *piCount = g_NumCaps;
        *piSize = sizeof(VIDEO_STREAM_CONFIG_CAPS);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetStreamCaps(int iIndex, AM_MEDIA_TYPE** ppmt, BYTE* pSCC) override {
        if (iIndex < 0 || iIndex >= g_NumCaps || !ppmt || !pSCC) return E_INVALIDARG;
        *ppmt = (AM_MEDIA_TYPE*)CoTaskMemAlloc(sizeof(AM_MEDIA_TYPE));
        if (!*ppmt) return E_OUTOFMEMORY;
        const VideoCap& c = g_Caps[iIndex];
        InitMediaTypeYUY2(*ppmt, c.width, c.height, c.fps);

        VIDEO_STREAM_CONFIG_CAPS* scc = (VIDEO_STREAM_CONFIG_CAPS*)pSCC;
        ZeroMemory(scc, sizeof(VIDEO_STREAM_CONFIG_CAPS));
        scc->guid = FORMAT_VideoInfo;
        scc->VideoStandard = AnalogVideo_None;
        scc->InputSize.cx = c.width;
        scc->InputSize.cy = c.height;
        scc->MinCroppingSize = scc->InputSize;
        scc->MaxCroppingSize = scc->InputSize;
        scc->CropGranularityX = 1;
        scc->CropGranularityY = 1;
        scc->MinOutputSize = scc->InputSize;
        scc->MaxOutputSize = scc->InputSize;
        scc->OutputGranularityX = 1;
        scc->OutputGranularityY = 1;
        scc->MinFrameInterval = 10000000LL / 60;
        scc->MaxFrameInterval = 10000000LL / 15;
        scc->MinBitsPerSecond = c.width * c.height * 16 * 15;
        scc->MaxBitsPerSecond = c.width * c.height * 16 * 60;
        return S_OK;
    }

    // IKsPropertySet
    HRESULT STDMETHODCALLTYPE Set(REFGUID, DWORD, LPVOID, DWORD, LPVOID, DWORD) override { return E_NOTIMPL; }
    HRESULT STDMETHODCALLTYPE Get(REFGUID guidPropSet, DWORD dwPropID, LPVOID, DWORD, LPVOID pPropData, DWORD cbPropData, DWORD* pcbReturned) override {
        if (guidPropSet != AMPROPSETID_Pin) return E_PROP_SET_UNSUPPORTED;
        if (dwPropID != 0) return E_PROP_ID_UNSUPPORTED;
        if (pcbReturned) *pcbReturned = sizeof(GUID);
        if (!pPropData) return S_OK;
        if (cbPropData < sizeof(GUID)) return E_UNEXPECTED;
        *(GUID*)pPropData = PIN_CATEGORY_CAPTURE;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE QuerySupported(REFGUID guidPropSet, DWORD dwPropID, DWORD* pTypeSupport) override {
        if (guidPropSet != AMPROPSETID_Pin) return E_PROP_SET_UNSUPPORTED;
        if (dwPropID != 0) return E_PROP_ID_UNSUPPORTED;
        if (pTypeSupport) *pTypeSupport = KSPROPERTY_SUPPORT_GET;
        return S_OK;
    }

    // IQualityControl
    HRESULT STDMETHODCALLTYPE Notify(IBaseFilter*, Quality) override { return S_OK; }
    HRESULT STDMETHODCALLTYPE SetSink(IQualityControl*) override { return S_OK; }
};

class AerocamEnumPins : public IEnumPins {
    LONG m_ref = 1;
    AerocamPin* m_pin = nullptr;
    ULONG m_idx = 0;
public:
    AerocamEnumPins(AerocamPin* pin, ULONG idx = 0) : m_pin(pin), m_idx(idx) {
        if (m_pin) m_pin->AddRef();
        InterlockedIncrement(&g_cDllRef);
    }
    ~AerocamEnumPins() {
        if (m_pin) m_pin->Release();
        InterlockedDecrement(&g_cDllRef);
    }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IEnumPins) {
            *ppv = static_cast<IEnumPins*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&m_ref); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&m_ref);
        if (r == 0) delete this;
        return r;
    }
    HRESULT STDMETHODCALLTYPE Next(ULONG cPins, IPin** ppPins, ULONG* pcFetched) override {
        if (!ppPins) return E_POINTER;
        ULONG fetched = 0;
        if (m_idx == 0 && cPins > 0 && m_pin) {
            ppPins[0] = static_cast<IPin*>(m_pin);
            m_pin->AddRef();
            fetched = 1;
            m_idx = 1;
        }
        if (pcFetched) *pcFetched = fetched;
        return (fetched == cPins) ? S_OK : S_FALSE;
    }
    HRESULT STDMETHODCALLTYPE Skip(ULONG cPins) override { m_idx += cPins; return m_idx <= 1 ? S_OK : S_FALSE; }
    HRESULT STDMETHODCALLTYPE Reset() override { m_idx = 0; return S_OK; }
    HRESULT STDMETHODCALLTYPE Clone(IEnumPins** ppEnum) override {
        if (!ppEnum) return E_POINTER;
        *ppEnum = new AerocamEnumPins(m_pin, m_idx);
        return S_OK;
    }
};

class AerocamFilter : public IBaseFilter, public IAMFilterMiscFlags {
    LONG m_ref = 1;
    FILTER_STATE m_state = State_Stopped;
    IFilterGraph* m_graph = nullptr;
    IReferenceClock* m_clock = nullptr;
    WCHAR m_name[128] = L"Aerocam Virtual Camera";
    AerocamPin* m_pin = nullptr;
public:
    AerocamFilter() {
        m_pin = new AerocamPin(this);
        InterlockedIncrement(&g_cDllRef);
    }
    ~AerocamFilter() {
        if (m_pin) { m_pin->StopStreaming(); m_pin->Release(); m_pin = nullptr; }
        if (m_clock) { m_clock->Release(); m_clock = nullptr; }
        InterlockedDecrement(&g_cDllRef);
    }

    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IPersist || riid == IID_IMediaFilter || riid == IID_IBaseFilter) {
            *ppv = static_cast<IBaseFilter*>(this);
        } else if (riid == IID_IAMFilterMiscFlags) {
            *ppv = static_cast<IAMFilterMiscFlags*>(this);
        } else {
            *ppv = nullptr;
            return E_NOINTERFACE;
        }
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&m_ref); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&m_ref);
        if (r == 0) delete this;
        return r;
    }

    // IPersist
    HRESULT STDMETHODCALLTYPE GetClassID(CLSID* pClassID) override {
        if (!pClassID) return E_POINTER;
        *pClassID = CLSID_AerocamVirtualCam;
        return S_OK;
    }

    // IMediaFilter
    HRESULT STDMETHODCALLTYPE Stop() override {
        m_state = State_Stopped;
        if (m_pin) m_pin->StopStreaming();
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE Pause() override {
        m_state = State_Paused;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE Run(REFERENCE_TIME) override {
        m_state = State_Running;
        if (m_pin) m_pin->StartStreaming();
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetState(DWORD, FILTER_STATE* State) override {
        if (!State) return E_POINTER;
        *State = m_state;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE SetSyncSource(IReferenceClock* pClock) override {
        if (m_clock) m_clock->Release();
        m_clock = pClock;
        if (m_clock) m_clock->AddRef();
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetSyncSource(IReferenceClock** pClock) override {
        if (!pClock) return E_POINTER;
        *pClock = m_clock;
        if (m_clock) m_clock->AddRef();
        return S_OK;
    }

    // IBaseFilter
    HRESULT STDMETHODCALLTYPE EnumPins(IEnumPins** ppEnum) override {
        if (!ppEnum) return E_POINTER;
        *ppEnum = new AerocamEnumPins(m_pin, 0);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE FindPin(LPCWSTR Id, IPin** ppPin) override {
        if (!Id || !ppPin) return E_POINTER;
        if (wcscmp(Id, L"Capture") == 0) {
            *ppPin = static_cast<IPin*>(m_pin);
            m_pin->AddRef();
            return S_OK;
        }
        *ppPin = nullptr;
        return VFW_E_NOT_FOUND;
    }
    HRESULT STDMETHODCALLTYPE QueryFilterInfo(FILTER_INFO* pInfo) override {
        if (!pInfo) return E_POINTER;
        wcscpy_s(pInfo->achName, m_name);
        pInfo->pGraph = m_graph;
        if (m_graph) m_graph->AddRef();
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE JoinFilterGraph(IFilterGraph* pGraph, LPCWSTR pName) override {
        m_graph = pGraph;
        if (pName) wcscpy_s(m_name, pName);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE QueryVendorInfo(LPWSTR* pVendorInfo) override {
        if (!pVendorInfo) return E_POINTER;
        static const wchar_t kVendor[] = L"ASD Open Source Project";
        const size_t count = sizeof(kVendor) / sizeof(wchar_t);
        *pVendorInfo = (LPWSTR)CoTaskMemAlloc(sizeof(kVendor));
        if (!*pVendorInfo) return E_OUTOFMEMORY;
        wcscpy_s(*pVendorInfo, count, kVendor);
        return S_OK;
    }

    // IAMFilterMiscFlags
    ULONG STDMETHODCALLTYPE GetMiscFlags() override {
        return AM_FILTER_MISC_FLAGS_IS_SOURCE;
    }
};

class AerocamClassFactory : public IClassFactory {
    LONG m_ref = 1;
public:
    AerocamClassFactory() { InterlockedIncrement(&g_cDllRef); }
    ~AerocamClassFactory() { InterlockedDecrement(&g_cDllRef); }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IClassFactory) {
            *ppv = static_cast<IClassFactory*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&m_ref); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&m_ref);
        if (r == 0) delete this;
        return r;
    }
    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* pUnkOuter, REFIID riid, void** ppv) override {
        if (pUnkOuter) return CLASS_E_NOAGGREGATION;
        AerocamFilter* f = new AerocamFilter();
        HRESULT hr = f->QueryInterface(riid, ppv);
        f->Release();
        return hr;
    }
    HRESULT STDMETHODCALLTYPE LockServer(BOOL fLock) override {
        if (fLock) InterlockedIncrement(&g_cDllRef);
        else InterlockedDecrement(&g_cDllRef);
        return S_OK;
    }
};

extern "C" BOOL WINAPI DllMain(HINSTANCE hInst, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        g_hModule = hInst;
        DisableThreadLibraryCalls(hInst);
    }
    return TRUE;
}

extern "C" HRESULT STDAPICALLTYPE DllGetClassObject(REFCLSID rclsid, REFIID riid, LPVOID* ppv) {
    if (!ppv) return E_POINTER;
    if (rclsid != CLSID_AerocamVirtualCam) return CLASS_E_CLASSNOTAVAILABLE;
    AerocamClassFactory* cf = new AerocamClassFactory();
    HRESULT hr = cf->QueryInterface(riid, ppv);
    cf->Release();
    return hr;
}

extern "C" HRESULT STDAPICALLTYPE DllCanUnloadNow() {
    return (g_cDllRef == 0) ? S_OK : S_FALSE;
}

static HRESULT RegisterComClsid(bool doRegister) {
    WCHAR clsidStr[64];
    StringFromGUID2(CLSID_AerocamVirtualCam, clsidStr, 64);
    WCHAR keyPath[256];
    swprintf_s(keyPath, L"SOFTWARE\\Classes\\CLSID\\%s", clsidStr);

    if (!doRegister) {
        RegDeleteTreeW(HKEY_LOCAL_MACHINE, keyPath);
        return S_OK;
    }

    WCHAR dllPath[MAX_PATH];
    GetModuleFileNameW(g_hModule, dllPath, MAX_PATH);

    HKEY hKey = nullptr;
    if (RegCreateKeyExW(HKEY_LOCAL_MACHINE, keyPath, 0, nullptr, 0, KEY_WRITE, nullptr, &hKey, nullptr) != ERROR_SUCCESS) {
        return SELFREG_E_CLASS;
    }
    const WCHAR* name = L"Aerocam Virtual Camera";
    RegSetValueExW(hKey, nullptr, 0, REG_SZ, (const BYTE*)name, (DWORD)((wcslen(name) + 1) * sizeof(WCHAR)));

    HKEY hInproc = nullptr;
    if (RegCreateKeyExW(hKey, L"InprocServer32", 0, nullptr, 0, KEY_WRITE, nullptr, &hInproc, nullptr) == ERROR_SUCCESS) {
        RegSetValueExW(hInproc, nullptr, 0, REG_SZ, (const BYTE*)dllPath, (DWORD)((wcslen(dllPath) + 1) * sizeof(WCHAR)));
        const WCHAR* tm = L"Both";
        RegSetValueExW(hInproc, L"ThreadingModel", 0, REG_SZ, (const BYTE*)tm, (DWORD)((wcslen(tm) + 1) * sizeof(WCHAR)));
        RegCloseKey(hInproc);
    }
    RegCloseKey(hKey);
    return S_OK;
}

extern "C" HRESULT STDAPICALLTYPE DllRegisterServer() {
    HRESULT hr = RegisterComClsid(true);
    if (FAILED(hr)) return hr;

    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    IFilterMapper2* fm = nullptr;
    hr = CoCreateInstance(CLSID_FilterMapper2, nullptr, CLSCTX_INPROC_SERVER, IID_IFilterMapper2, (void**)&fm);
    if (SUCCEEDED(hr) && fm) {
        REGPINTYPES pinTypes = { &MEDIATYPE_Video, &MEDIASUBTYPE_YUY2 };
        REGFILTERPINS2 pins = {};
        pins.dwFlags = REG_PINFLAG_B_OUTPUT;
        pins.cInstances = 1;
        pins.nMediaTypes = 1;
        pins.lpMediaType = &pinTypes;

        REGFILTER2 rf2 = {};
        rf2.dwVersion = 2;
        rf2.dwMerit = MERIT_DO_NOT_USE;
        rf2.cPins2 = 1;
        rf2.rgPins2 = &pins;

        IMoniker* pMoniker = nullptr;
        hr = fm->RegisterFilter(
            CLSID_AerocamVirtualCam,
            L"Aerocam Virtual Camera",
            &pMoniker,
            &CLSID_VideoInputDeviceCategory,
            L"Aerocam Virtual Camera",
            &rf2
        );
        if (pMoniker) pMoniker->Release();
        fm->Release();
    }
    CoUninitialize();
    return hr;
}

extern "C" HRESULT STDAPICALLTYPE DllUnregisterServer() {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    IFilterMapper2* fm = nullptr;
    if (SUCCEEDED(CoCreateInstance(CLSID_FilterMapper2, nullptr, CLSCTX_INPROC_SERVER, IID_IFilterMapper2, (void**)&fm)) && fm) {
        fm->UnregisterFilter(&CLSID_VideoInputDeviceCategory, L"Aerocam Virtual Camera", CLSID_AerocamVirtualCam);
        fm->Release();
    }
    CoUninitialize();
    return RegisterComClsid(false);
}
