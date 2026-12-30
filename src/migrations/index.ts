import * as migration_20260112_063824 from './20260112_063824';
import * as migration_20260112_163613_split_email_sms_settings from './20260112_163613_split_email_sms_settings';
import * as migration_20260516_125650_add_maintenance_retention from './20260516_125650_add_maintenance_retention';
import * as migration_20260731_171745_add_api_key_strategy from './20260731_171745_add_api_key_strategy';
import * as migration_20260821_192600_add_localization_settings from './20260821_192600_add_localization_settings';
import * as migration_20261110_150700_add_lagebild from './20261110_150700_add_lagebild';
import * as migration_20261110_170500_add_users_reset_password_requested_at from './20261110_170500_add_users_reset_password_requested_at';
import * as migration_20261110_180000_add_lagebild_period_days from './20261110_180000_add_lagebild_period_days';
import * as migration_20261110_190000_add_group_icons from './20261110_190000_add_group_icons';
import * as migration_20261110_190100_set_group_icons from './20261110_190100_set_group_icons';
import * as migration_20261110_200000_add_lagebild_bar_hours from './20261110_200000_add_lagebild_bar_hours';
import * as migration_20261111_100000_add_subscriber_confirmation from './20261111_100000_add_subscriber_confirmation';
import * as migration_20261112_100000_add_availability_target_and_event_source from './20261112_100000_add_availability_target_and_event_source';
import * as migration_20261112_100100_backfill_status_events from './20261112_100100_backfill_status_events';
import * as migration_20261112_200000_add_incident_availability_class from './20261112_200000_add_incident_availability_class';
import * as migration_20261113_100000_add_report_recipients from './20261113_100000_add_report_recipients';
import * as migration_20261113_200000_add_status_box_settings from './20261113_200000_add_status_box_settings';
import * as migration_20261115_100000_add_settings_language from './20261115_100000_add_settings_language';
import * as migration_20261116_100000_drop_settings_language from './20261116_100000_drop_settings_language';
import * as migration_20261116_200000_sms_templates_follow_language from './20261116_200000_sms_templates_follow_language';
import * as migration_20261116_300000_add_report_mail_limit from './20261116_300000_add_report_mail_limit';
import * as migration_20261116_400000_approve_existing_sms_subscribers from './20261116_400000_approve_existing_sms_subscribers';
import * as migration_20261116_500000_add_classification_rules from './20261116_500000_add_classification_rules';
import * as migration_20261116_500100_seed_classification_rules from './20261116_500100_seed_classification_rules';
import * as migration_20261116_600000_add_message_templates from './20261116_600000_add_message_templates';
import * as migration_20261116_700000_seed_message_templates from './20261116_700000_seed_message_templates';
import * as migration_20261116_800000_add_notification_ntfy_body from './20261116_800000_add_notification_ntfy_body';
import * as migration_20261116_900000_add_incident_update_texts from './20261116_900000_add_incident_update_texts';
import * as migration_20261117_100000_add_is_test from './20261117_100000_add_is_test';
import * as migration_20261118_100000_add_service_lifecycle from './20261118_100000_add_service_lifecycle';
import * as migration_20261118_200000_add_report_display from './20261118_200000_add_report_display';
import * as migration_20261118_300000_add_maintenance_update_texts from './20261118_300000_add_maintenance_update_texts';
import * as migration_20261119_100000_add_maintenance_kind from './20261119_100000_add_maintenance_kind';
import * as migration_20261119_200000_add_maintenance_affects_service from './20261119_200000_add_maintenance_affects_service';
import * as migration_20261119_300000_add_notification_draft_flag from './20261119_300000_add_notification_draft_flag';
import * as migration_20261120_100000_add_status_before_incident from './20261120_100000_add_status_before_incident';
import * as migration_20261120_100100_add_incident_service_choices from './20261120_100100_add_incident_service_choices';
import * as migration_20261124_100000_remove_lagebild_variant_both from './20261124_100000_remove_lagebild_variant_both';
import * as migration_20261125_100000_users_roles from './20261125_100000_users_roles';
import * as migration_20261126_100000_subscribers_groups from './20261126_100000_subscribers_groups';
import * as migration_20261127_100000_subscribers_all_groups_not_null from './20261127_100000_subscribers_all_groups_not_null';
import * as migration_20261128_100000_settings_lagebild_cache_minutes from './20261128_100000_settings_lagebild_cache_minutes';
import * as migration_20261129_100000_settings_auto_refresh_minutes from './20261129_100000_settings_auto_refresh_minutes';
import * as migration_20261130_100000_settings_auto_refresh_show_interval from './20261130_100000_settings_auto_refresh_show_interval';
import * as migration_20261203_100000_add_status_message_global from './20261203_100000_add_status_message_global';
import * as migration_20261203_200000_add_availability_settings_global from './20261203_200000_add_availability_settings_global';
import * as migration_20261204_100000_roles_as_data from './20261204_100000_roles_as_data';
import * as migration_20261204_200000_areas from './20261204_200000_areas';
import * as migration_20261209_100000_settings_legend from './20261209_100000_settings_legend';
import * as migration_20261209_200000_roles_builtin_names from './20261209_200000_roles_builtin_names';
import * as migration_20261209_300000_drop_old_user_role_fields from './20261209_300000_drop_old_user_role_fields';
import * as migration_20261209_400000_drop_old_settings_fields from './20261209_400000_drop_old_settings_fields';
import * as migration_20261209_500000_add_users_sub from './20261209_500000_add_users_sub';
import * as migration_20261214_100000_settings_help_contacts from './20261214_100000_settings_help_contacts';
import * as migration_20261215_100000_add_ticker_global from './20261215_100000_add_ticker_global';
import * as migration_20261228_100000_unsubscribe_switches from './20261228_100000_unsubscribe_switches';
import * as migration_20261228_200000_settings_search_indexing from './20261228_200000_settings_search_indexing';
import * as migration_20261229_100000_subscribers_service_groups from './20261229_100000_subscribers_service_groups';
import * as migration_20261229_200000_subscriber_groups from './20261229_200000_subscriber_groups';
import * as migration_20261229_300000_notification_audience from './20261229_300000_notification_audience';
import * as migration_20261229_400000_incident_maintenance_audience from './20261229_400000_incident_maintenance_audience';
import * as migration_20261229_500000_template_audience from './20261229_500000_template_audience';
import * as migration_20261229_600000_service_short_code from './20261229_600000_service_short_code';
import * as migration_20261230_100000_settings_theme from './20261230_100000_settings_theme';
import * as migration_20261230_200000_settings_status_labels from './20261230_200000_settings_status_labels';

export const migrations = [
  {
    up: migration_20260112_063824.up,
    down: migration_20260112_063824.down,
    name: '20260112_063824',
  },
  {
    up: migration_20260112_163613_split_email_sms_settings.up,
    down: migration_20260112_163613_split_email_sms_settings.down,
    name: '20260112_163613_split_email_sms_settings',
  },
  {
    up: migration_20260516_125650_add_maintenance_retention.up,
    down: migration_20260516_125650_add_maintenance_retention.down,
    name: '20260516_125650_add_maintenance_retention',
  },
  {
    up: migration_20260731_171745_add_api_key_strategy.up,
    down: migration_20260731_171745_add_api_key_strategy.down,
    name: '20260731_171745_add_api_key_strategy',
  },
  {
    up: migration_20260821_192600_add_localization_settings.up,
    down: migration_20260821_192600_add_localization_settings.down,
    name: '20260821_192600_add_localization_settings',
  },
  {
    up: migration_20261110_150700_add_lagebild.up,
    down: migration_20261110_150700_add_lagebild.down,
    name: '20261110_150700_add_lagebild',
  },
  {
    up: migration_20261110_170500_add_users_reset_password_requested_at.up,
    down: migration_20261110_170500_add_users_reset_password_requested_at.down,
    name: '20261110_170500_add_users_reset_password_requested_at',
  },
  {
    up: migration_20261110_180000_add_lagebild_period_days.up,
    down: migration_20261110_180000_add_lagebild_period_days.down,
    name: '20261110_180000_add_lagebild_period_days',
  },
  {
    up: migration_20261110_190000_add_group_icons.up,
    down: migration_20261110_190000_add_group_icons.down,
    name: '20261110_190000_add_group_icons',
  },
  {
    up: migration_20261110_190100_set_group_icons.up,
    down: migration_20261110_190100_set_group_icons.down,
    name: '20261110_190100_set_group_icons',
  },
  {
    up: migration_20261110_200000_add_lagebild_bar_hours.up,
    down: migration_20261110_200000_add_lagebild_bar_hours.down,
    name: '20261110_200000_add_lagebild_bar_hours',
  },
  {
    up: migration_20261111_100000_add_subscriber_confirmation.up,
    down: migration_20261111_100000_add_subscriber_confirmation.down,
    name: '20261111_100000_add_subscriber_confirmation',
  },
  {
    up: migration_20261112_100000_add_availability_target_and_event_source.up,
    down: migration_20261112_100000_add_availability_target_and_event_source.down,
    name: '20261112_100000_add_availability_target_and_event_source',
  },
  {
    up: migration_20261112_100100_backfill_status_events.up,
    down: migration_20261112_100100_backfill_status_events.down,
    name: '20261112_100100_backfill_status_events',
  },
  {
    up: migration_20261112_200000_add_incident_availability_class.up,
    down: migration_20261112_200000_add_incident_availability_class.down,
    name: '20261112_200000_add_incident_availability_class',
  },
  {
    up: migration_20261113_100000_add_report_recipients.up,
    down: migration_20261113_100000_add_report_recipients.down,
    name: '20261113_100000_add_report_recipients',
  },
  {
    up: migration_20261113_200000_add_status_box_settings.up,
    down: migration_20261113_200000_add_status_box_settings.down,
    name: '20261113_200000_add_status_box_settings',
  },
  {
    up: migration_20261115_100000_add_settings_language.up,
    down: migration_20261115_100000_add_settings_language.down,
    name: '20261115_100000_add_settings_language',
  },
  {
    up: migration_20261116_100000_drop_settings_language.up,
    down: migration_20261116_100000_drop_settings_language.down,
    name: '20261116_100000_drop_settings_language',
  },
  {
    up: migration_20261116_200000_sms_templates_follow_language.up,
    down: migration_20261116_200000_sms_templates_follow_language.down,
    name: '20261116_200000_sms_templates_follow_language',
  },
  {
    up: migration_20261116_300000_add_report_mail_limit.up,
    down: migration_20261116_300000_add_report_mail_limit.down,
    name: '20261116_300000_add_report_mail_limit',
  },
  {
    up: migration_20261116_400000_approve_existing_sms_subscribers.up,
    down: migration_20261116_400000_approve_existing_sms_subscribers.down,
    name: '20261116_400000_approve_existing_sms_subscribers',
  },
  {
    up: migration_20261116_500000_add_classification_rules.up,
    down: migration_20261116_500000_add_classification_rules.down,
    name: '20261116_500000_add_classification_rules',
  },
  {
    up: migration_20261116_500100_seed_classification_rules.up,
    down: migration_20261116_500100_seed_classification_rules.down,
    name: '20261116_500100_seed_classification_rules',
  },
  {
    up: migration_20261116_600000_add_message_templates.up,
    down: migration_20261116_600000_add_message_templates.down,
    name: '20261116_600000_add_message_templates',
  },
  {
    up: migration_20261116_700000_seed_message_templates.up,
    down: migration_20261116_700000_seed_message_templates.down,
    name: '20261116_700000_seed_message_templates',
  },
  {
    up: migration_20261116_800000_add_notification_ntfy_body.up,
    down: migration_20261116_800000_add_notification_ntfy_body.down,
    name: '20261116_800000_add_notification_ntfy_body',
  },
  {
    up: migration_20261116_900000_add_incident_update_texts.up,
    down: migration_20261116_900000_add_incident_update_texts.down,
    name: '20261116_900000_add_incident_update_texts',
  },
  {
    up: migration_20261117_100000_add_is_test.up,
    down: migration_20261117_100000_add_is_test.down,
    name: '20261117_100000_add_is_test',
  },
  {
    up: migration_20261118_100000_add_service_lifecycle.up,
    down: migration_20261118_100000_add_service_lifecycle.down,
    name: '20261118_100000_add_service_lifecycle',
  },
  {
    up: migration_20261118_200000_add_report_display.up,
    down: migration_20261118_200000_add_report_display.down,
    name: '20261118_200000_add_report_display',
  },
  {
    up: migration_20261118_300000_add_maintenance_update_texts.up,
    down: migration_20261118_300000_add_maintenance_update_texts.down,
    name: '20261118_300000_add_maintenance_update_texts',
  },
  {
    up: migration_20261119_100000_add_maintenance_kind.up,
    down: migration_20261119_100000_add_maintenance_kind.down,
    name: '20261119_100000_add_maintenance_kind',
  },
  {
    up: migration_20261119_200000_add_maintenance_affects_service.up,
    down: migration_20261119_200000_add_maintenance_affects_service.down,
    name: '20261119_200000_add_maintenance_affects_service',
  },
  {
    up: migration_20261119_300000_add_notification_draft_flag.up,
    down: migration_20261119_300000_add_notification_draft_flag.down,
    name: '20261119_300000_add_notification_draft_flag',
  },
  {
    up: migration_20261120_100000_add_status_before_incident.up,
    down: migration_20261120_100000_add_status_before_incident.down,
    name: '20261120_100000_add_status_before_incident',
  },
  {
    up: migration_20261120_100100_add_incident_service_choices.up,
    down: migration_20261120_100100_add_incident_service_choices.down,
    name: '20261120_100100_add_incident_service_choices',
  },
  {
    up: migration_20261124_100000_remove_lagebild_variant_both.up,
    down: migration_20261124_100000_remove_lagebild_variant_both.down,
    name: '20261124_100000_remove_lagebild_variant_both',
  },
  {
    up: migration_20261125_100000_users_roles.up,
    down: migration_20261125_100000_users_roles.down,
    name: '20261125_100000_users_roles',
  },
  {
    up: migration_20261126_100000_subscribers_groups.up,
    down: migration_20261126_100000_subscribers_groups.down,
    name: '20261126_100000_subscribers_groups',
  },
  {
    up: migration_20261127_100000_subscribers_all_groups_not_null.up,
    down: migration_20261127_100000_subscribers_all_groups_not_null.down,
    name: '20261127_100000_subscribers_all_groups_not_null',
  },
  {
    up: migration_20261128_100000_settings_lagebild_cache_minutes.up,
    down: migration_20261128_100000_settings_lagebild_cache_minutes.down,
    name: '20261128_100000_settings_lagebild_cache_minutes',
  },
  {
    up: migration_20261129_100000_settings_auto_refresh_minutes.up,
    down: migration_20261129_100000_settings_auto_refresh_minutes.down,
    name: '20261129_100000_settings_auto_refresh_minutes',
  },
  {
    up: migration_20261130_100000_settings_auto_refresh_show_interval.up,
    down: migration_20261130_100000_settings_auto_refresh_show_interval.down,
    name: '20261130_100000_settings_auto_refresh_show_interval',
  },
  {
    up: migration_20261203_100000_add_status_message_global.up,
    down: migration_20261203_100000_add_status_message_global.down,
    name: '20261203_100000_add_status_message_global',
  },
  {
    up: migration_20261203_200000_add_availability_settings_global.up,
    down: migration_20261203_200000_add_availability_settings_global.down,
    name: '20261203_200000_add_availability_settings_global',
  },
  {
    up: migration_20261204_100000_roles_as_data.up,
    down: migration_20261204_100000_roles_as_data.down,
    name: '20261204_100000_roles_as_data',
  },
  {
    up: migration_20261204_200000_areas.up,
    down: migration_20261204_200000_areas.down,
    name: '20261204_200000_areas',
  },
  {
    up: migration_20261209_100000_settings_legend.up,
    down: migration_20261209_100000_settings_legend.down,
    name: '20261209_100000_settings_legend',
  },
  {
    up: migration_20261209_200000_roles_builtin_names.up,
    down: migration_20261209_200000_roles_builtin_names.down,
    name: '20261209_200000_roles_builtin_names',
  },
  {
    up: migration_20261209_300000_drop_old_user_role_fields.up,
    down: migration_20261209_300000_drop_old_user_role_fields.down,
    name: '20261209_300000_drop_old_user_role_fields',
  },
  {
    up: migration_20261209_400000_drop_old_settings_fields.up,
    down: migration_20261209_400000_drop_old_settings_fields.down,
    name: '20261209_400000_drop_old_settings_fields',
  },
  {
    up: migration_20261209_500000_add_users_sub.up,
    down: migration_20261209_500000_add_users_sub.down,
    name: '20261209_500000_add_users_sub',
  },
  {
    up: migration_20261214_100000_settings_help_contacts.up,
    down: migration_20261214_100000_settings_help_contacts.down,
    name: '20261214_100000_settings_help_contacts',
  },
  {
    up: migration_20261215_100000_add_ticker_global.up,
    down: migration_20261215_100000_add_ticker_global.down,
    name: '20261215_100000_add_ticker_global',
  },
  {
    up: migration_20261228_100000_unsubscribe_switches.up,
    down: migration_20261228_100000_unsubscribe_switches.down,
    name: '20261228_100000_unsubscribe_switches',
  },
  {
    up: migration_20261228_200000_settings_search_indexing.up,
    down: migration_20261228_200000_settings_search_indexing.down,
    name: '20261228_200000_settings_search_indexing',
  },
  {
    up: migration_20261229_100000_subscribers_service_groups.up,
    down: migration_20261229_100000_subscribers_service_groups.down,
    name: '20261229_100000_subscribers_service_groups',
  },
  {
    up: migration_20261229_200000_subscriber_groups.up,
    down: migration_20261229_200000_subscriber_groups.down,
    name: '20261229_200000_subscriber_groups',
  },
  {
    up: migration_20261229_300000_notification_audience.up,
    down: migration_20261229_300000_notification_audience.down,
    name: '20261229_300000_notification_audience',
  },
  {
    up: migration_20261229_400000_incident_maintenance_audience.up,
    down: migration_20261229_400000_incident_maintenance_audience.down,
    name: '20261229_400000_incident_maintenance_audience',
  },
  {
    up: migration_20261229_500000_template_audience.up,
    down: migration_20261229_500000_template_audience.down,
    name: '20261229_500000_template_audience',
  },
  {
    up: migration_20261229_600000_service_short_code.up,
    down: migration_20261229_600000_service_short_code.down,
    name: '20261229_600000_service_short_code',
  },
  {
    up: migration_20261230_100000_settings_theme.up,
    down: migration_20261230_100000_settings_theme.down,
    name: '20261230_100000_settings_theme',
  },
  {
    up: migration_20261230_200000_settings_status_labels.up,
    down: migration_20261230_200000_settings_status_labels.down,
    name: '20261230_200000_settings_status_labels',
  },
];
