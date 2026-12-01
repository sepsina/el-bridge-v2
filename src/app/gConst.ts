import * as gIF from './gIF';

export const SHORT_BAT_REPORT = 2;
export const HIST_LEN         = 50;

export const USB_MSG_ITEM_REPORT = 0x01;
export const USB_MSG_EP_CMD      = 0x02;

export const USB_PART_NUM_REQ    = 101;
export const USB_PART_NUM_RSP    = 102;
export const USB_NWK_PARAMS_REQ  = 103;
export const USB_NWK_PARAMS_RSP  = 104;
export const USB_NWK_PARAMS_SET  = 105;
export const USB_NODE_PARAMS_REQ = 106;
export const USB_NODE_PARAMS_RSP = 107;
export const USB_NODE_PARAMS_SET = 108;

export const HOPS_MAX = 8;

export const ENS_015_AQ = 1500;
export const SHT40_018  = 1800;
export const PB_023     = 2300;
export const SSR_009    = 900;

export const PART_NAMES: Record<number, string> = {
    [SHT40_018]: 'SHT40',
    [SSR_009]:   'SSR-009',
    [PB_023]:    'PB-023',
};

export const ITEM_TTL       = 900; // seconds
export const ITEM_VALID_TTL = 600; // seconds

export const NO_UNIT   = 0;
export const DEG_C     = 1;
export const DEG_F     = 2;
export const RH_UNIT   = 3;
export const VOLT_UNIT = 4;

export const NG_STYLE = {
    color: '#000000',
    bgColor: '#ffffff',
    bgOpacity: 1.0,
    fontSize: 20,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: '#000000',
    borderRadius: 0,
    paddingTop: 4,
    paddingRight: 6,
    paddingBottom: 2,
    paddingLeft: 6
};

export const BORDER_STYLES = [
    "solid",
    "dashed",
    "dotted"
];

export const XSTAT_HYSTERESIS = 0.5;

export const dummyOnOff: gIF.on_off_actuator_t = {
    name: '- - - - -',
    valid: false,
    partNum: 0,
    addr: 0,
    endPoint: 0
}

export const invalidStat = {
    name: '- - -',
    partNum: 0,
    setPoint: 0,
    prevSetPoint: 0,
    switchingThreshold: 0,
    hysteresis: 0,
    addr: 0,
    endPoint: 0,
    actuators: []
}



