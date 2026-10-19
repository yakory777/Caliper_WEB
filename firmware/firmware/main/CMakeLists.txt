idf_component_register(
    SRCS "main.c" "protocol.c" "analog.c" "caliper.c" "joystick.c" "settings.c" "ble_nus.c"
    INCLUDE_DIRS "."
    REQUIRES driver esp_adc esp_timer nvs_flash bt
)
