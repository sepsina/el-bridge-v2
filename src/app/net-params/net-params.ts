import {
    Component,
    ElementRef,
    viewChild,
    inject,
    signal,
    computed,
    effect,
    untracked,
    ChangeDetectionStrategy,
    afterNextRender,
    OnDestroy
} from '@angular/core';

import { CommonModule } from '@angular/common';
import {
    form,
    FormField,
    minLength,
    maxLength,
    required,
    debounce,
    min,
    max,
    disabled
} from '@angular/forms/signals';

import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { CdkDrag, CdkDragHandle} from '@angular/cdk/drag-drop';

import { StorageService } from '../services/storage.service';
import { UsbService } from '../services/usb.service';
import { Globals } from '../services/globals';

import * as gConst from '../gConst';
import * as gIF from '../gIF'


interface NetFormModel {
    key: string;
    address: number;
    channel: number;
}

@Component({
    selector: 'app-net-params',
    standalone: true,
    imports: [
        CommonModule,
        FormField,
        CdkDrag,
        CdkDragHandle
    ],
    templateUrl: './net-params.html',
    styleUrls: ['./net-params.scss'],
    host: {
        '[attr.id]': 'hostID'
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetParams implements OnDestroy {

    readonly hostID = 'net-dlg';
    netKeyRef = viewChild.required('netKey', {read: ElementRef});

    readonly usb = inject(UsbService);
    readonly globals = inject(Globals);
    private readonly dialogRef = inject(DialogRef);

    readonly isBridge = computed(() => this.usb.deviceName().toLowerCase() === 'usb_bridge');
    readonly title = computed(() => this.usb.deviceName());
    readonly addrLbl = computed(() =>
        this.isBridge() ? 'address (0 for bridge):' : 'address (1-250):'
    );
    readonly isRead = computed(() => this.globals.nwk_params() !== null);
    readonly isReading = signal(false);

    readonly txBuf = new Uint8Array(1024);
    readonly rwBuf = new gIF.rwBuf_t();
    private readTimer: any = null;
    private readTimeoutTimer: any = null;

    // Source-of-truth model signal
    private readonly formModel = signal<NetFormModel>({
        key: '----------------',
        address: 250,
        channel: 17
    });

    // Form schema
    protected readonly netForm = form(this.formModel, (path) => {
        // Intercepts input mutations; delays updates to formModel until the input blurs
        debounce(path.key, 'blur');
        debounce(path.address, 'blur');
        debounce(path.channel, 'blur');

        required(path.key, { message: 'key is required.' });
        minLength(path.key, 16, { message: 'to short' });
        maxLength(path.key, 16, { message: 'to long' });

        disabled(path.address, { when: () => this.isBridge() });
        required(path.address, { message: 'address is required.' });
        min(path.address, () => (this.isBridge() ? 0 : 1), {
            message: () => `address must be >= ${this.isBridge() ? 0 : 1}`
        });
        max(path.address, 250, { message: 'address must be <= 250' });

        required(path.channel, { message: 'channel is required.' });
        min(path.channel, 11, { message: `channel must be >= 11` });
        max(path.channel, 26, { message: 'channel must be <= 26' });

    });

    private readonly nwkParamsRef = effect(() => {
        const params = this.globals.nwk_params();
        if(params != null) {
            untracked(() => this.nwkParamsEvent(params));
        }
    });

    constructor() {

        // Reset cached globals so values from the previous run are not loaded
        this.globals.nwk_params.set(null);

        if(this.isBridge()) {
            this.formModel.update(m => ({ ...m, address: 0 }));
        }

        this.rwBuf.wrBuf = new DataView(this.txBuf.buffer);

        // Focus & select input on render
        afterNextRender(() => {
            const inputEl = this.netKeyRef().nativeElement;
            inputEl.focus();
            inputEl.select();
        });
    }

    /***********************************************************************************************
     * @fn          ngOnDestroy
     *
     * @brief
     *
     */
    ngOnDestroy(): void {
        clearTimeout(this.readTimer);
        clearTimeout(this.readTimeoutTimer);
        // Clear cached params upon exiting
        this.globals.nwk_params.set(null);
    }

    /***********************************************************************************************
     * @fn          save
     *
     * @brief
     *
     */
    save(): void {
        if(this.netForm().invalid()) {
            return;
        }
        this.dialogRef.close(this.formModel().key);
    }

    /***********************************************************************************************
     * @fn          close
     *
     * @brief
     *
     */
    close() {
        this.dialogRef.close();
    }

    /***********************************************************************************************
     * @fn          getNwkParams
     *
     * @brief
     *
     */
    getNwkParams(){

        if (this.isReading()) {
            return;
        }
        this.isReading.set(true);
        this.globals.nwk_params.set(null);

        clearTimeout(this.readTimer);
        clearTimeout(this.readTimeoutTimer);

        this.readTimer = setTimeout(() => {
            this._getNwkParams();
        }, 300);

        // Reset flag after 2.5s if no response arrives
        this.readTimeoutTimer = setTimeout(() => {
            this.isReading.set(false);
        }, 2500);
    }

    private _getNwkParams() {

        this.rwBuf.wrIdx = 0;

        this.rwBuf.write_uint8(gConst.USB_NWK_PARAMS_REQ);

        const len = this.rwBuf.wrIdx;
        const frame = this.txBuf.slice(0, len);

        this.usb.addOutFrame(frame);
    }

    /***********************************************************************************************
     * @fn          setNwkParams
     *
     * @brief       Validates form and transmits network parameters to the USB device.
     *
     */
    setNwkParams(){

        if (this.netForm().invalid()) {
            return;
        }
        const { key, address, channel } = this.formModel();

        this.rwBuf.wrIdx = 0;
        this.rwBuf.write_uint8(gConst.USB_NWK_PARAMS_SET);

        for(let i = 0; i < 16; i++) {
            this.rwBuf.write_uint8(key.charCodeAt(i) || 0);
        }

        this.rwBuf.write_uint8(address);
        this.rwBuf.write_uint8(channel);

        const len = this.rwBuf.wrIdx;
        const frame = this.txBuf.slice(0, len);

        this.usb.addOutFrame(frame);
    }

    /***********************************************************************************************
     * fn          nwkParamsEvent
     *
     * brief
     *
     */
    nwkParamsEvent(params: gIF.nwkParams_t) {

        this.isReading.set(false);
        clearTimeout(this.readTimeoutTimer);

        console.log('nwkParamsEvent', params);
        this.formModel.set({
            key: params.key,
            address: params.address,
            channel: params.ch
        });
    }

}
