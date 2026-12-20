#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <dshow.h>
#include <initguid.h>
#include <stdio.h>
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

int main() {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);

    HMODULE hDll = LoadLibraryW(L"AerocamVcam.dll");
    if (!hDll) {
        printf("FAIL: LoadLibraryW failed (%lu)\n", GetLastError());
        return 1;
    }

    auto pfnGetClassObject = (PFN_DllGetClassObject)GetProcAddress(hDll, "DllGetClassObject");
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
