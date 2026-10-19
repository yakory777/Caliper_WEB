#include "analog.h"

#include "config.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_check.h"
#include "esp_log.h"

/* В IDF < 5.2 ослабление называлось ADC_ATTEN_DB_11 */
#ifndef ADC_ATTEN_DB_12
#define ADC_ATTEN_DB_12 ADC_ATTEN_DB_11
#endif

static const char *TAG = "analog";

typedef struct {
    gpio_num_t pin;
    adc_channel_t ch;
} ch_map_t;

static ch_map_t s_map[] = {
    { PIN_JOY_X, 0 },
    { PIN_JOY_Y, 0 },
    { PIN_VBAT,  0 },
};
#define MAP_COUNT (sizeof(s_map) / sizeof(s_map[0]))

static adc_oneshot_unit_handle_t s_adc;
static adc_cali_handle_t s_cali;

esp_err_t analog_init(void)
{
    adc_oneshot_unit_init_cfg_t unit_cfg = { .unit_id = ADC_UNIT_1 };
    ESP_RETURN_ON_ERROR(adc_oneshot_new_unit(&unit_cfg, &s_adc), TAG, "adc unit");

    adc_oneshot_chan_cfg_t chan_cfg = {
        .atten = ADC_ATTEN_DB_12,
        .bitwidth = ADC_BITWIDTH_DEFAULT,
    };

    for (size_t i = 0; i < MAP_COUNT; i++) {
        adc_unit_t unit;
        ESP_RETURN_ON_ERROR(adc_oneshot_io_to_channel(s_map[i].pin, &unit, &s_map[i].ch),
                            TAG, "gpio %d is not an ADC pin", s_map[i].pin);
        ESP_RETURN_ON_FALSE(unit == ADC_UNIT_1, ESP_ERR_INVALID_ARG, TAG,
                            "gpio %d is not on ADC1", s_map[i].pin);
        ESP_RETURN_ON_ERROR(adc_oneshot_config_channel(s_adc, s_map[i].ch, &chan_cfg),
                            TAG, "channel config");
    }

#if ADC_CALI_SCHEME_CURVE_FITTING_SUPPORTED
    adc_cali_curve_fitting_config_t cali_cfg = {
        .unit_id = ADC_UNIT_1,
        .chan = s_map[2].ch, /* канал батареи */
        .atten = ADC_ATTEN_DB_12,
        .bitwidth = ADC_BITWIDTH_DEFAULT,
    };
    if (adc_cali_create_scheme_curve_fitting(&cali_cfg, &s_cali) != ESP_OK) {
        ESP_LOGW(TAG, "ADC calibration unavailable, using rough scaling");
        s_cali = NULL;
    }
#endif
    return ESP_OK;
}

int analog_read_raw(gpio_num_t pin)
{
    for (size_t i = 0; i < MAP_COUNT; i++) {
        if (s_map[i].pin == pin) {
            int raw = 0;
            if (adc_oneshot_read(s_adc, s_map[i].ch, &raw) != ESP_OK) {
                return -1;
            }
            return raw;
        }
    }
    return -1;
}

int analog_battery_mv(void)
{
    long sum = 0;
    int n = 0;
    for (int i = 0; i < 16; i++) {
        int raw = analog_read_raw(PIN_VBAT);
        if (raw >= 0) {
            sum += raw;
            n++;
        }
    }
    if (n == 0) {
        return -1;
    }
    int raw_avg = (int)(sum / n);

    int pin_mv = 0;
    if (s_cali == NULL || adc_cali_raw_to_voltage(s_cali, raw_avg, &pin_mv) != ESP_OK) {
        pin_mv = raw_avg * 2500 / 4095; /* грубая оценка без калибровки */
    }
    return pin_mv * VBAT_DIVIDER;
}

int analog_battery_percent(int mv)
{
    if (mv <= VBAT_EMPTY_MV) {
        return 0;
    }
    if (mv >= VBAT_FULL_MV) {
        return 100;
    }
    return (mv - VBAT_EMPTY_MV) * 100 / (VBAT_FULL_MV - VBAT_EMPTY_MV);
}
