#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <dshow.h>
#include <initguid.h>
#include <stdio.h>
#include <wchar.h>
#include "shared_frame.h"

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

typedef HRESULT (STDAPICALLTYPE *PFN_DllGetClassObject)(REFCLSID, REFIID, LPVOID*);

static bool IsTimestampFresh(uint64_t tsMs, uint64_t nowMs) {
    if (tsMs == 0 || nowMs == 0) return false;
    if (tsMs > nowMs + 5000ULL) return false;
    if (nowMs > tsMs && (nowMs - tsMs) > 2000ULL) return false;
    return true;
}

int main() {
    // 1. Verify ABI layout & staleness boundary logic
    if (sizeof(AerocamShmHeader) != 64) {
        printf("FAIL: AerocamShmHeader size=%zu (expected 64)\n", sizeof(AerocamShmHeader));
        return 1;
    }
    const uint64_t nowMs = 1766700000000ULL;
    if (IsTimestampFresh(0, nowMs)) { printf("FAIL: ts=0 should be stale\n"); return 1; }
    if (IsTimestampFresh(nowMs - 2001ULL, nowMs)) { printf("FAIL: ts-2001 should be stale\n"); return 1; }
    if (IsTimestampFresh(nowMs + 60000ULL, nowMs)) { printf("FAIL: future skew should be invalid\n"); return 1; }
    if (!IsTimestampFresh(nowMs - 1999ULL, nowMs)) { printf("FAIL: ts-1999 should be fresh\n"); return 1; }
    if (!IsTimestampFresh(nowMs, nowMs)) { printf("FAIL: ts==now should be fresh\n"); return 1; }
    printf("OK: SHM 64-byte ABI & staleness boundaries verified\n");

    CoInitializeEx(nullptr, COINIT_MULTITHREADED);

    // Load local DLL next to test_vcam.exe (never system/installed copy)
    wchar_t exePath[MAX_PATH] = {};
    GetModuleFileNameW(nullptr, exePath, MAX_PATH);
    wchar_t* slash = wcsrchr(exePath, L'\\');
    if (slash) *(slash + 1) = L'\0';
    wchar_t dllPath[MAX_PATH] = {};
    swprintf_s(dllPath, MAX_PATH, L"%lsAerocamVcam.dll", exePath);

    HMODULE hDll = LoadLibraryW(dllPath);
    if (!hDll) {
        printf("FAIL: LoadLibraryW failed (%lu)\n", GetLastError());
        return 1;
    }

    auto pfnGetClassObject = reinterpret_cast<PFN_DllGetClassObject>(
        reinterpret_cast<void*>(GetProcAddress(hDll, "DllGetClassObject")));
    if (!pfnGetClassObject) {
        printf("FAIL: DllGetClassObject not found\n");
        return 1;
    }

    IClassFactory* cf = nullptr;
    HRESULT hr = pfnGetClassObject(CLSID_AerocamVirtualCam, IID_IClassFactory, (void**)&cf);
    if (FAILED(hr) || !cf) {
        printf("FAIL: DllGetClassObject hr=0x%08lx\n", hr);
        return 1;
    }

    IBaseFilter* filter = nullptr;
    hr = cf->CreateInstance(nullptr, IID_IBaseFilter, (void**)&filter);
    cf->Release();
    if (FAILED(hr) || !filter) {
        printf("FAIL: CreateInstance IBaseFilter hr=0x%08lx\n", hr);
        return 1;
    }

    LPWSTR vendor = nullptr;
    hr = filter->QueryVendorInfo(&vendor);
    if (FAILED(hr) || !vendor || wcscmp(vendor, L"ASD Open Source Project") != 0) {
        printf("FAIL: QueryVendorInfo mismatch\n");
        if (vendor) CoTaskMemFree(vendor);
        return 1;
    }
    CoTaskMemFree(vendor);
    printf("OK: QueryVendorInfo = ASD Open Source Project\n");

    IEnumPins* enumPins = nullptr;
    hr = filter->EnumPins(&enumPins);
    if (FAILED(hr) || !enumPins) {
        printf("FAIL: EnumPins hr=0x%08lx\n", hr);
        return 1;
    }

    IPin* pin = nullptr;
    ULONG fetched = 0;
    hr = enumPins->Next(1, &pin, &fetched);
    enumPins->Release();
    if (FAILED(hr) || fetched != 1 || !pin) {
        printf("FAIL: Next pin hr=0x%08lx\n", hr);
        return 1;
    }

    IAMStreamConfig* sc = nullptr;
    hr = pin->QueryInterface(IID_IAMStreamConfig, (void**)&sc);
    if (FAILED(hr) || !sc) {
        printf("FAIL: IAMStreamConfig hr=0x%08lx\n", hr);
        return 1;
    }

    int count = 0, size = 0;
    sc->GetNumberOfCapabilities(&count, &size);
    printf("OK: IAMStreamConfig capabilities=%d, scc_size=%d\n", count, size);
    sc->Release();

    IKsPropertySet* ks = nullptr;
    hr = pin->QueryInterface(IID_IKsPropertySet, (void**)&ks);
    if (FAILED(hr) || !ks) {
        printf("FAIL: IKsPropertySet hr=0x%08lx\n", hr);
        return 1;
    }
    GUID cat{};
    DWORD ret = 0;
    hr = ks->Get(AMPROPSETID_Pin, 0, nullptr, 0, &cat, sizeof(cat), &ret);
    ks->Release();
    if (FAILED(hr) || cat != PIN_CATEGORY_CAPTURE) {
        printf("FAIL: PIN_CATEGORY_CAPTURE mismatch\n");
        return 1;
    }
    printf("OK: IKsPropertySet PIN_CATEGORY_CAPTURE verified\n");

    pin->Release();
    filter->Release();
    FreeLibrary(hDll);
    CoUninitialize();
    printf("ALL VCAM DLL TESTS PASSED\n");
    return 0;
}
