import {
    AfterViewInit,
    Component,
    ElementRef,
    HostListener,
    OnInit,
    OnDestroy,
    viewChild,
    inject,
    signal,
    effect,
    computed
} from '@angular/core';
import { DragDropModule, CdkDragEnd, CdkDragStart } from "@angular/cdk/drag-drop";
import { httpResource } from '@angular/common/http';
import { ResizeObserverDirective } from './directives/resize-observer.directive';
import { Dialog, DialogModule } from '@angular/cdk/dialog';
import { OverlayModule } from '@angular/cdk/overlay';

import { CommonModule } from '@angular/common';

import { StorageService } from './services/storage.service';
import { UtilsService } from './services/utils.service';
import { UsbService } from './services/usb.service';

import type { UsbDeviceInfo } from '../../electron/preload';

import * as gConst from './gConst';
import * as gIF from './gIF';

import { ItemStylePipe } from './pipes/item-style.pipe';
import { ItemPositionPipe } from './pipes/item-position.pipe';

@Component({
    selector: 'app-root',
    standalone: true,
    imports: [
        CommonModule,
        DragDropModule,
        ResizeObserverDirective,
        DialogModule,
        OverlayModule,
        ItemStylePipe,
        ItemPositionPipe
    ],
    templateUrl: 'app.component.html',
    styleUrls: ['app.component.scss'],
    host: {
        '(window:beforeunload)': 'closeComms()'
    }
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {

    floorPlanRef = viewChild.required('floorPlanRef', {read: ElementRef});

    private readonly defaultFloorPlan = './assets/floor_plan.jpg';

    imgWidth = signal<number>(0);
    bkgImgWidth = signal<number>(1920);
    bkgImgHeight = signal<number>(1080);
    bkgImgUrl = signal<string>('');

    imgDim = computed(() => {
        const width = this.imgWidth();
        const bkgW = this.bkgImgWidth();
        const bkgH = this.bkgImgHeight();
        const height = bkgW > 0 ? Math.round((width / bkgW) * bkgH) : 0;
        return { width, height };
    });

    partsUrl = signal<string>('./assets/parts.json');
    partMap = new Map<number, gIF.part_t>();
    isDraggingEnabled = signal<boolean>(false);

    selectedItemState = signal<{
        selectedItem: gIF.keyVal_t | null;
        showCtrl: boolean;
        showCorr: boolean;
        showBattery: boolean;
        showGraph: boolean;
    }>({
        selectedItem: null,
        showCtrl: false,
        showCorr: false,
        showBattery: false,
        showGraph: false
    });

    trash = 1;

    capTmo: ReturnType<typeof setTimeout> | null = null;
    footerTmo: ReturnType<typeof setTimeout> | null = null;
    footerStatus = signal('');

    //strIdx = 0;
    //usbStatus = signal('usb not connected');

    private removeUsbListener?: () => void;

    itemsList = computed(() => {
        const map = this.storage.itemMap();
        return Array.from(map.entries()).map(([key, value]) => ({ key, value }));
    });

    private partsResource = httpResource<gIF.partDesc_t[]>(() => {
        const url = this.partsUrl();
        return url || undefined;
    });

    private partsSyncEffect = effect(() => {
        const parts = this.partsResource.value();
        const err = this.partsResource.error();
        if(parts) {
            this.partMap.clear();
            for(const desc of parts) {
                this.partMap.set(desc.partNum, {
                    devName: desc.devName,
                    part: desc.part,
                    url: desc.url
                });
            }
        }
        if(err) {
            console.error('Parts catalog resource fetch failed:', err);
        }
    });

    t_event = effect(()=>{
        const t = this.storage.tempEvent();
        setTimeout(()=>{
            this.tempEvent(t);
        }, 0);
    });

    pb_event = effect(()=>{
        const trig = this.storage.pbEvent();
        setTimeout(()=>{
            this.pbEvent(trig);
        }, 0);
    });

    storage = inject(StorageService);
    utils = inject(UtilsService);
    usb = inject(UsbService);
    dialog = inject(Dialog);

    constructor() {
        // ---
    }

    /***********************************************************************************************
     * fn          onUsbConnectClick
     *
     * brief
     *
     */
    async onUsbReqDev(): Promise<void> {
        await this.usb.requestDevice();
    }

    /***********************************************************************************************
     * fn          ngAfterViewInit
     *
     * brief
     *
     */
    async ngAfterViewInit() {
        /*
        try {
            window.resizeTo(window.screen.availWidth, window.screen.availHeight);
            window.resizeBy(-100, -100);
            window.moveTo(50, 50);
        } catch(e) {
            console.log(e);
        }
        */

        await this.setBkgImg();

        //setTimeout(() => this.init(), 10);
        //setTimeout(() => this.capitalizeAtIndex(), 500);

    }



    /***********************************************************************************************
     * fn          ngOnInit
     *
     * brief
     *
     */
    ngOnInit() {

        this.removeUsbListener = window.electronUSB.onUsbDevicesAvailable((devices) => {
            this.getUSB(devices);
        });

        setTimeout(() => {
            this.usb.initApp();
        }, 100);
    }

    /***********************************************************************************************
     * fn          ngOnDestroy
     *
     * brief
     *
     */
    ngOnDestroy() {

        if(this.capTmo) clearTimeout(this.capTmo);
        if(this.footerTmo) clearTimeout(this.footerTmo);

        if(this.removeUsbListener){
            this.removeUsbListener();
        }
        window.electronUDP.close('ng-on-destroy');
        // ---
    }

    /***********************************************************************************************
     * fn          closeComms
     *
     * brief
     *
     */
    closeComms(){
        this.usb.closeDevice();
    };

    /***********************************************************************************************
     * fn          setBkgImg
     *
     */
    async setBkgImg(): Promise<void> {

        // Check if a custom floor plan was previously saved in Electron
        const savedDataUrl = await window.electronFS.getSavedBg();

        // Use the saved image if available, otherwise fall back to your default asset
        const bkgImgSrc = savedDataUrl ?? this.defaultFloorPlan;

        // Load the image to measure dimensions and update signals
        this.loadImageAndUpdateSignals(bkgImgSrc);
    }

    /***********************************************************************************************
     * fn          loadImageAndUpdateSignals
     *
     */
    private loadImageAndUpdateSignals(imgSrc: string): void {

        const bkgImg = new Image();

        bkgImg.onload = () => {
            this.bkgImgWidth.set(bkgImg.naturalWidth);
            this.bkgImgHeight.set(bkgImg.naturalHeight);
            this.bkgImgUrl.set(`url('${imgSrc}')`);

            const container = this.floorPlanRef().nativeElement;
            this.imgWidth.set(container.getBoundingClientRect().width);
        };

        bkgImg.onerror = () => {
            console.error(`Failed to load floor plan image: ${imgSrc}`);
        };

        bkgImg.src = imgSrc;
    }

    /***********************************************************************************************
     * fn          chooseBackground
     *
     */
     async chooseBackground(): Promise<void> {
        try {
            const newDataUrl = await window.electronFS.selectAndSaveBg();
            if(newDataUrl) {
                this.loadImageAndUpdateSignals(newDataUrl);
            }
        }
        catch(err) {
            console.error('Failed to select background:', err);
        }
    }

    /***********************************************************************************************
     * @fn          onDragEnded
     *
     * @brief
     *
     */
    onDragEnded(event: CdkDragEnd, keyVal: gIF.keyVal_t) {

        const { width, height } = this.imgDim();
        if(width === 0 || height === 0) return;

        const evtPos = event.source.getFreeDragPosition();
        const pos: gIF.nsPos_t = {
            x: evtPos.x / width,
            y: evtPos.y / height,
        };

        this.storage.setItemPos(pos, keyVal);
    }

    /***********************************************************************************************
     * @fn          onDragStarted
     *
     * @brief
     *
     */
    onDragStarted(event: CdkDragStart, keyVal: gIF.keyVal_t) {

        this.storage.itemMap.update((map) => {
            const newMap = new Map(map);
            const mapItem = map.get(keyVal.key);
            if(mapItem) {
                newMap.set(keyVal.key, {
                    ...mapItem,
                    drag: true
                });
            }
            return newMap;
        });
    }

    /***********************************************************************************************
     * @fn          setStyles
     *
     * @brief
     *
     */
    async setStyles() {

        const currentSelection = this.selectedItemState().selectedItem;
        if (!currentSelection) {
            console.warn('Style dialog abort: No item selected.');
            return;
        }

        const { SetStyles } = await import('./set-styles/set-styles');
        const dlgRef = this.dialog.open(SetStyles, {
            data: {
            keyVal: currentSelection // Cleanly forward the verified dataset bundle
            },
            restoreFocus: false
        });

        dlgRef.closed.subscribe((style: any) => {
            if (style) {
                this.storage.setItemStyle(style, currentSelection);
            }
        });
    }

    /***********************************************************************************************
     * @fn          setName
     *
     * brief
     *
     */

    async setName() {

        const currentSelection = this.selectedItemState().selectedItem;

        if (!currentSelection) {
            console.warn('Name dialog abort: No item selected.');
            return;
        }

        const { SetName } = await import('./set-name/set-name');
        const dlgRef = this.dialog.open(SetName, {
            data: {
                keyVal: currentSelection
            },
            restoreFocus: false
        });

        dlgRef.closed.subscribe((data: any) => {
            if (data) {
                this.storage.setItemName(data, currentSelection);
            }
        });
    }

    /***********************************************************************************************
     * @fn          setCorr
     *
     * @brief
     *
     */
    async setCorr() {

        const currentSelection = this.selectedItemState().selectedItem;
        if (!currentSelection) {
            console.warn('Correction dialog abort: No item selected.');
            return;
        }

        const { SetCorr } = await import('./set-corr/set-corr');
        const dlgRef = this.dialog.open<gIF.valCorr_t>(SetCorr, {
            restoreFocus: false,
            data: {
                keyVal: currentSelection
            }
        });

        dlgRef.closed.subscribe((valCorr) => {
            if(valCorr) {
                this.storage.setItemCorr(valCorr, currentSelection);
            }
        });
    }

    /***********************************************************************************************
     * @fn          graph
     *
     * @brief
     *
     */
    async graph() {

        const currentSelection = this.selectedItemState().selectedItem;
        if (!currentSelection) {
            console.warn('Graph dialog abort: No item selected.');
            return;
        }

        const { Graph } = await import('./chart/chart');
        const dlgRef = this.dialog.open(Graph, {
            data: {
                keyVal: currentSelection
            },
            restoreFocus: false
        });

        dlgRef.closed.subscribe((data) => {
            console.log(`graph dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * @fn          getUSB
     *
     * @brief
     *
     */
    async getUSB(devs: UsbDeviceInfo[]) {

        await this.usb.closeDevice();

        const { SelUSB } = await import('./sel-usb/sel-usb');
        const dlgRef = this.dialog.open(SelUSB, {
            data: {
                devices: devs,
            },
            restoreFocus: false,

        });
        dlgRef.closed.subscribe((data: any)=>{
            console.log(`sel-usb dlg data: ${data}`);
            if(data != undefined) {
                window.electronUSB.selectUsbDevice(data as string);
            }
            else {
                window.electronUSB.cancelUsbDevice();
            }
        });
    }

    /***********************************************************************************************
     * @fn          editThermostats
     *
     * @brief
     *
     */
    async editThermostats() {

        const { EditStats } = await import('./x-stat/x-stat');
        const dlgRef = this.dialog.open(EditStats, {
            data: {
                partsMap: this.partMap
            },
            restoreFocus: false,
        });
        dlgRef.closed.subscribe((data)=>{
            console.log(`stats dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * @fn          showLogs
     *
     * @brief
     *
     */
    async showLogs() {

        const { ShowLogs } = await import('./logs/show-logs');
        const dlgRef = this.dialog.open(ShowLogs, {
            restoreFocus: false,
        });
        dlgRef.closed.subscribe((data)=>{
            console.log(`logs dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * @fn          showAbout
     *
     * @brief
     *
     */
    async showAbout() {

        const currentSelection = this.selectedItemState().selectedItem;
        if (!currentSelection) {
            console.warn('About dialog abort: No item selected.');
            return;
        }

        const { About } = await import('./about/about');
        const dlgRef = this.dialog.open(About, {
            data: {
                item: currentSelection.value, // Preserves passing the underlying value structure
                partsMap: this.partMap
            },
            restoreFocus: false
        });

        dlgRef.closed.subscribe((data) => {
            console.log(`about dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * @fn          showBattery
     *
     * @brief
     *
     */
    async showBattery() {

        const currentSelection = this.selectedItemState().selectedItem;
        if (!currentSelection) {
            console.warn('Battery dialog abort: No item selected.');
            return;
        }

        const { Battery } = await import('./battery/battery');
        const dlgRef = this.dialog.open(Battery, {
            data: {
                item: currentSelection.value,
                partsMap: this.partMap
            },
            restoreFocus: false
        });

        dlgRef.closed.subscribe((data) => {
            console.log(`battery dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * @fn          showSSR
     *
     * @brief
     *
     */
    async showSSR() {

        const currentSelection = this.selectedItemState().selectedItem;
        if (!currentSelection) {
            console.warn('SSR dialog abort: No item selected.');
            return;
        }

        const { SSR } = await import('./ssr/ssr');
        const dlgRef = this.dialog.open(SSR, {
            data: {
                item: currentSelection.value
            },
            restoreFocus: false
        });

        dlgRef.closed.subscribe((data) => {
            console.log(`ssr dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * @fn          netParamsDlg
     *
     * @brief
     *
     */
    async netParamsDlg() {

        const { NetParams } = await import('./net-params/net-params');
        const dlgRef = this.dialog.open(NetParams, {
            restoreFocus: false,
        });
        dlgRef.closed.subscribe((data)=>{
            console.log(`net params dlg data: ${data}`);
        });
    }

    /***********************************************************************************************
     * fn          onResize
     *
     * brief
     *
     */
    onResize(event: ResizeObserverEntry) {

        this.imgWidth.set(event.contentRect.width);
    }

        /***********************************************************************************************
     * fn          selectItemForEditing
     *
     * brief
     *
     */
    selectItemForEditing(keyVal: gIF.keyVal_t) {

        const item = keyVal.value;

        let showCtrl = false;
        let showCorr = false;
        let showBattery = false;

        switch (item.partNum) {
            case gConst.SSR_009:
                showCtrl = true;
                break;
            case gConst.SHT40_018:
                showBattery = true;
                if(item.group === gIF.eGroup_t.E_GROUP_TEMPERATURE){
                    showCorr = true;
                }
                break;
            case gConst.PB_023:
                showBattery = true;
                break;
        }

        this.selectedItemState.set({
            selectedItem: keyVal,
            showCtrl,
            showCorr,
            showBattery,
            showGraph: (item.vals?.length ?? 0) > 1
        });
    }

    /***********************************************************************************************
     * fn          clearSelection
     *
     * brief
     *
     */
    clearSelection() {
        this.selectedItemState.set({
            selectedItem: null,
            showCtrl: false,
            showCorr: false,
            showBattery: false,
            showGraph: false
        });
    }

    /***********************************************************************************************
     * fn          mouseEnterAttr
     *
     * brief       Shows item info in the footer for a few seconds
     */
    mouseEnterItem(keyVal: gIF.keyVal_t) {

        const { name, partNum, group, type, addr } = keyVal.value;

        const groupNames: Partial<Record<gIF.eGroup_t, string>> = {
            [gIF.eGroup_t.E_GROUP_TEMPERATURE]: 't',
            [gIF.eGroup_t.E_GROUP_HUMIDITY]: 'rh',
            [gIF.eGroup_t.E_GROUP_ON_OFF]: 'on/off'
        };
        const typeNames: Partial<Record<gIF.eType_t, string>> = {
            [gIF.eType_t.E_TYPE_SENSOR]: 'sensor',
            [gIF.eType_t.E_TYPE_ACTUATOR]: 'actuator',
            [gIF.eType_t.E_TYPE_SWITCH]: 'switch'
        };

        const partName = gConst.PART_NAMES[partNum] ?? 'unknown';
        const groupName = groupNames[group] ?? 'unknown';
        const typeName = typeNames[type] ?? 'unknown';

        this.footerStatus.set(`${name}: ${partName}/${groupName}-${typeName}@${addr}`);

        if(this.footerTmo) clearTimeout(this.footerTmo);
        this.footerTmo = setTimeout(() => {
            this.footerStatus.set('');
            this.footerTmo = null;
        }, 5000);
    }

    /***********************************************************************************************
     * fn          mouseLeaveItem
     *
     */
    mouseLeaveItem() {
        if(this.footerTmo) {
            clearTimeout(this.footerTmo);
            this.footerTmo = null;
        }
        this.footerStatus.set('');
    }

    /***********************************************************************************************
     * fn          tempEvent
     *
     * brief
     *
     */
    tempEvent(event: gIF.tempEvent_t){

        const key = this.storage.xstatKey(event.addr, event.endPoint);
        const nvXstat = this.storage.nvXstatsMap.get(key);

        if (!nvXstat || !nvXstat.actuators.length) {
            return;
        }

        let changed = false;

        // Calculate hysteresis boundaries
        const upperLimit = nvXstat.setPoint + nvXstat.hysteresis;
        const lowerLimit = nvXstat.setPoint - nvXstat.hysteresis;

        // Reset workPoint when setPoint changes
        if(nvXstat.setPoint !== nvXstat.prevSetPoint) {
            changed = true;
            nvXstat.prevSetPoint = nvXstat.setPoint;
            nvXstat.switchingThreshold = lowerLimit;
        }

        // Update workPoint only at hysteresis boundaries
        if(event.temp >= upperLimit) {
            if(nvXstat.switchingThreshold > nvXstat.setPoint){
                changed = true;
                nvXstat.switchingThreshold = lowerLimit;
            }
        }

        if(event.temp <= lowerLimit) {
            if(nvXstat.switchingThreshold < nvXstat.setPoint){
                changed = true;
                nvXstat.switchingThreshold = upperLimit;
            }
        }

        if(changed) {
            this.storage.storeXstat(nvXstat);
        }

        // Determine actuator command (ON: 0x01, OFF: 0x00)
        const cmd = event.temp < nvXstat.switchingThreshold ? 0x01 : 0x00;

        // Apply command to all actuators
        for(const actuator of nvXstat.actuators) {
            // Send cmd to actuator
        }

    }

    /***********************************************************************************************
     * fn          pbEvent
     *
     * brief
     *
     */
    pbEvent(event: gIF.pbEvent_t){
        console.log(`Push button event: Address=${event.addr}, Endpoint=${event.endPoint}`);
    }

    /***********************************************************************************************
     * fn          disableRightClick
     *
     * brief
     *
     */
    disableRightClick(event: MouseEvent){
        event.preventDefault();
        event.stopPropagation();
    }

    /***********************************************************************************************
     * fn          capitalizeAtIndex
     *
     * brief
     *
     *
    capitalizeAtIndex() {

        if(this.usb.valid_dev_flag() === false) {
            const status = this.usbStatus().toLowerCase();
            if(status.length > 0) {
                this.strIdx = (this.strIdx + 1) % status.length;
                this.usbStatus.set(
                    status.slice(0, this.strIdx) +
                    status[this.strIdx].toUpperCase() +
                    status.slice(this.strIdx + 1)
                );
            }
        }
        this.capTmo = setTimeout(() => this.capitalizeAtIndex(), 200);
    }
    */
    /***********************************************************************************************
     * @fn          moveSelectedItem
     * @brief       Shared logic for moving the selected item via keyboard or touch buttons
     */
    moveSelectedItem(direction: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', fast = false) {

        const currentSelection = this.selectedItemState().selectedItem;
        if(!currentSelection || !this.isDraggingEnabled()) {
            return;
        }
        const latestKeyVal = this.itemsList().find(item => item.key === currentSelection.key);
        if(!latestKeyVal) {
            return;
        }
        const step = fast ? 0.01 : 0.002;
        const pos = latestKeyVal.value.pos || { x: 0, y: 0 };

        const containerEl = this.floorPlanRef().nativeElement as HTMLElement;
        const selectedEl = containerEl.querySelector('.item-selected') as HTMLElement;

        let maxX = 1;
        let maxY = 1;

        if(selectedEl) {
            const containerRect = containerEl.getBoundingClientRect();
            const selectedRect = selectedEl.getBoundingClientRect();

            if(containerRect.width > 0 && containerRect.height > 0) {
                maxX = Math.max(0, 1 - (selectedRect.width / containerRect.width));
                maxY = Math.max(0, 1 - (selectedRect.height / containerRect.height));
            }
        }

        let newX = pos.x;
        let newY = pos.y;

        switch(direction) {
            case 'ArrowLeft':  newX = Math.max(0, pos.x - step); break;
            case 'ArrowRight': newX = Math.min(maxX, pos.x + step); break;
            case 'ArrowUp':    newY = Math.max(0, pos.y - step); break;
            case 'ArrowDown':  newY = Math.min(maxY, pos.y + step); break;
        }

        this.storage.setItemPos({ x: newX, y: newY }, latestKeyVal);
    }

    /***********************************************************************************************
     * @fn          onKeyDown
     * @brief       Keyboard listener wrapper
     */
    @HostListener('window:keydown', ['$event'])
    onKeyDown(event: KeyboardEvent) {
        const arrowKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
        if(!arrowKeys.includes(event.key)) return;

        const target = event.target as HTMLElement | null;
        if(target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        if(!this.selectedItemState().selectedItem || !this.isDraggingEnabled()) return;

        event.preventDefault();
        this.moveSelectedItem(event.key as any, event.shiftKey);
    }

}


