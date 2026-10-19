#include "settings.h"

#include "esp_log.h"
#include "nvs.h"
#include "nvs_flash.h"

static const char *TAG = "settings";
static const char *NS = "caliper";

esp_err_t settings_init(settings_t *out)
{
    out->offset_cmm = 0;
    out->use_inch = false;
    out->autostream = true;

    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    if (err != ESP_OK) {
        return err;
    }

    nvs_handle_t h;
    if (nvs_open(NS, NVS_READONLY, &h) != ESP_OK) {
        return ESP_OK; /* ещё ничего не сохраняли */
    }
    int32_t off;
    uint8_t u8;
    if (nvs_get_i32(h, "offset", &off) == ESP_OK) {
        out->offset_cmm = off;
    }
    if (nvs_get_u8(h, "inch", &u8) == ESP_OK) {
        out->use_inch = u8 != 0;
    }
    if (nvs_get_u8(h, "auto", &u8) == ESP_OK) {
        out->autostream = u8 != 0;
    }
    nvs_close(h);
    ESP_LOGI(TAG, "loaded: offset=%ld inch=%d auto=%d",
             (long)out->offset_cmm, out->use_inch, out->autostream);
    return ESP_OK;
}

esp_err_t settings_save(const settings_t *s)
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(NS, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    nvs_set_i32(h, "offset", s->offset_cmm);
    nvs_set_u8(h, "inch", s->use_inch ? 1 : 0);
    nvs_set_u8(h, "auto", s->autostream ? 1 : 0);
    err = nvs_commit(h);
    nvs_close(h);
    return err;
}
